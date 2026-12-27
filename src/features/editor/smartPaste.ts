import type { EditorState } from "@codemirror/state"
import { nestedTableInsert, parseTableSource, serializeTable, sheetRows } from "./tableOps"
import { inCode } from "./writing"

export function isUrl(text: string): boolean {
  const value = text.trim()
  if (!value || /\s/.test(value)) return false
  return /^(https?:\/\/|mailto:|www\.)/i.test(value)
}

export function formatSmartPaste(text: string, selected: string): string | null {
  const raw = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n")
  const cells = !selected && sheetRows(raw)
  if (cells && cells.length > 1) return serializeTable(cells[0], [], cells.slice(1))
  if (raw.includes("\t")) return null
  const trimmed = raw.trim()
  if (/\n[ \t]*\n|^[ \t]+\S/m.test(raw)) return null
  if (!trimmed) return null

  if (isUrl(trimmed)) {
    const url = trimmed.startsWith("www.") ? `https://${trimmed}` : trimmed
    if (selected.includes("\n")) return null
    if (selected.trim()) return `[${selected}](${url})`
    return `<${url}>`
  }

  const lines = raw.split("\n")
  if (lines.length < 2 || selected) return null
  if (lines.some((line) => /^(?:~~~|```|---|===|\$\$|!\[|\[.+?\]\(|<\/?[a-z]|\d+\) )/i.test(line))) return null
  if (lines.some((line) => /^(\s*[-*+] |\s*\d+\. |\s*#|> |\|)/.test(line))) return null

  const items = lines.map((line) => line.trim()).filter((line) => line.length > 0)
  // Only promote a paste that already looks like a list of short phrases or checklist lines.
  // A single long line, or any sentence, stays plain text.
  if (items.length < 2) return null
  if (items.some((line) => line.length > 40 || /[。！？.!?]$/.test(line))) return null

  return items.map((line) => `- ${line}`).join("\n")
}

export function smartPasteForSelection(state: EditorState, text: string) {
  const { from, to } = state.selection.main
  if (state.selection.ranges.length !== 1 || inCode(state, from) || inCode(state, to)) return null
  const line = state.doc.lineAt(from)
  const before = state.doc.sliceString(line.from, from)
  const after = state.doc.sliceString(to, state.doc.lineAt(to).to)
  // Preserve a link destination, including the selected "url" placeholder from Ctrl+K.
  if (/\]\([^)]*$/.test(before) || /<$/.test(before) && /^>/.test(after)) return null
  if (text.trim().includes("\n") && (before || after)) {
    if (after || from !== to) return null
    const raw = text.replace(/\r\n?/g, "\n").trimEnd()
    const grid = sheetRows(text)
    const table = grid && grid.length > 1 ? serializeTable(grid[0], [], grid.slice(1))
      : raw.split("\n").every(line => /^\s*\|/.test(line)) && parseTableSource(raw) ? raw : null
    if (table) {
      const nested = nestedTableInsert(state, table)
      return nested ? nested.text + "\n" : null
    }
    // Pasting short phrases into an empty item should not add a second marker.
    const item = /^((?:[ \t]*>[ \t]?)*[ \t]*)([-+*]|(\d{1,9})[.)])([ \t]+)(\[[ xX]\][ \t]+)?$/.exec(before)
    if (!item || /[\t|]/.test(text)) return null
    const list = formatSmartPaste(text, "")
    if (!list?.startsWith("- ")) return null
    const [, indent, marker, number, space, task] = item
    return list.split("\n").map((line, index) => {
      const content = line.slice(2)
      if (!index) return content
      const next = number ? String(Number(number) + index) + marker.slice(-1) : marker
      return indent + next + space + (task ? "[ ] " : "") + content
    }).join("\n")
  }
  return formatSmartPaste(text, state.doc.sliceString(from, to))
}

// Parse clipboard markup in an inert template. Copy only text and a small
// set of writing structures, never the original HTML or its attributes.
export function webPaste(html: string): string | null {
  if (!/<(?:h[1-6]|ul|ol|a|strong|em|pre)\b/i.test(html)) return null
  const template = document.createElement("template")
  template.innerHTML = html
  if (template.content.querySelector("table, img, iframe, svg, form")) return null
  function convert(node: Node): string {
    if (node.nodeType === Node.TEXT_NODE) return (node.textContent ?? "").replace(/\s+/g, " ").replace(/([\\*_[\]<>])/g, "\\$1")
    if (!(node instanceof Element)) return ""
    const tag = node.tagName
    if (["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"].includes(tag)) return ""
    if (tag === "BR") return "  \n"
    if (tag === "PRE") {
      const body = node.textContent ?? ""
      const fence = "`".repeat(Math.max(3, ...(body.match(/`+/g) ?? []).map(run => run.length + 1)))
      return "\n\n" + fence + "\n" + body + "\n" + fence + "\n\n"
    }
    const body = Array.from(node.childNodes, convert).join("")
    const content = body.trim()
    if (!content) return ""
    if (/^H[1-6]$/.test(tag)) return "\n\n" + "#".repeat(Number(tag[1])) + " " + content + "\n\n"
    if (tag === "P" || tag === "DIV") return "\n\n" + content + "\n\n"
    if (tag === "STRONG" || tag === "B") return "**" + content + "**"
    if (tag === "EM" || tag === "I") return "*" + content + "*"
    if (tag === "A") {
      const href = node.getAttribute("href") ?? ""
      if (/^(?:https?:\/\/|mailto:)[^\s<>]+$/i.test(href)) return "[" + content + "](" + href.replace(/\(/g, "%28").replace(/\)/g, "%29") + ")"
    }
    if (tag === "OL" || tag === "UL") return "\n\n" + content + "\n\n"
    if (tag === "LI") {
      const list = node.parentElement
      const prefix = list?.tagName === "OL" ? (Array.from(list.children).indexOf(node) + 1) + ". " : "- "
      return prefix + content.replace(/\n+/g, "\n" + " ".repeat(prefix.length)) + "\n"
    }
    return body
  }
  return Array.from(template.content.childNodes, convert).join("").replace(/\n[ \t]*\n+/g, "\n\n").trim() || null
}
