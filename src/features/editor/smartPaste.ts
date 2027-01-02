import type { EditorState } from "@codemirror/state"
import type { EditorView } from "@codemirror/view"
import { findTableAt, nestedTableInsert, parseTableSource, pasteCells, serializeTable, sheetRows, splitRow } from "./tableOps"
import { inCode } from "./writing"

export function isUrl(text: string): boolean {
  const value = text.trim()
  if (!value || /\s/.test(value)) return false
  return /^(https?:\/\/|mailto:|www\.)/i.test(value)
}

export function formatSmartPaste(text: string, selected: string): string | null {
  const raw = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n")
  const table = !selected && clipboardTable(raw, "")
  if (table) return table.source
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

// Prefer the editable representation when a spreadsheet also exports a PNG preview.
export function clipboardText(data: DataTransfer) {
  return data.getData("text/markdown") || data.getData("text/tab-separated-values") || data.getData("text/plain")
}

function pipeTable(text: string, inferSeparator = false) {
  if (!text.includes("|") || !/[\r\n]/.test(text)) return null
  const lines = text.replace(/\r\n?/g, "\n").trim().split("\n").map(line => line.trim()).filter(Boolean)
  // parseTableSource also accepts container prefixes and trailing prose. Only
  // treat a standalone table as a grid, so surrounding text is never discarded.
  if (!lines.every(line => line.includes("|") && !/^\s*>/.test(line))) return null
  if (lines.length < 2) return null
  // Never merge separate grids (including two adjacent HTML tables).
  if (lines.some((line, index) => index > 1 && /^[|:\s-]+$/.test(line) && line.includes("---"))) return null
  // Some web copy buttons omit the delimiter row. Require a rectangular grid
  // with explicit outer pipes so ordinary prose and shell pipelines stay literal.
  if (inferSeparator && !/^[|:\s-]+$/.test(lines[1]) && lines.every(line => line.startsWith("|") && line.endsWith("|"))) {
    const width = splitRow(lines[0]).length
    if (width < 2 || width > 256 || !lines.every(line => splitRow(line).length === width)) return null
    lines.splice(1, 0, "|" + " --- |".repeat(width))
  }
  const source = lines.join("\n")
  const parsed = parseTableSource(source)
  return parsed && { source, values: [parsed.header, ...parsed.rows] }
}

const tableMarkup = /<(?:table|tr)\b|\brole\s*=\s*["']?(?:table|grid|row)\b|display\s*:\s*table\b/i

export function clipboardTable(text: string, html: string, sheetHint = false) {
  const hasTable = tableMarkup.test(html)
  const markdown = pipeTable(text, !hasTable)
  if (markdown) return markdown
  // Browser paragraph breaks can add empty lines between TSV rows. Leave
  // quoted spreadsheet cells alone, since blank lines there are meaningful.
  const rows = sheetRows(text, sheetHint && !hasTable)
    ?? (text.includes("\t") && !text.includes('"') && /\n *\r?\n/.test(text)
      ? sheetRows(text.replace(/\r?\n(?: *\r?\n)+/g, "\n")) : null)
  // Excel's UnicodeText can represent a literal pair of quotes exactly like
  // TSV field delimiters. HTML preserves the distinction and literal markup.
  if (hasTable) {
    const rich = pipeTable(webPaste(html) ?? "")
    if (rich && (!rows || (rich.values.length === rows.length && rich.values[0].length === rows[0].length))) {
      return rich
    }
  }
  if (rows && (rows.length > 1 || sheetHint || hasTable)) {
    return { source: serializeTable(rows[0], [], rows.slice(1)), values: rows }
  }
  return null
}

function placeTable(state: EditorState, source: string) {
  const nested = nestedTableInsert(state, source)
  if (nested) return nested.text + "\n"
  const { from, to } = state.selection.main
  const before = state.sliceDoc(Math.max(0, from - 2), from)
  const after = state.sliceDoc(to, to + 2)
  const prefix = !before || before === "\n" || before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n"
  const suffix = after.startsWith("\n\n") ? "" : !after || after.startsWith("\n") ? "\n" : "\n\n"
  return prefix + source + suffix
}

function canTransform(state: EditorState) {
  const { from, to } = state.selection.main
  return !state.readOnly && state.selection.ranges.length === 1 && !inCode(state, from) && (to === from || !inCode(state, to))
}

export function smartPasteForSelection(state: EditorState, text: string, html = "") {
  if (!canTransform(state)) return null
  return formatSelection(state, text, html, clipboardTable(text, html))
}

function formatSelection(state: EditorState, text: string, html: string, table: ReturnType<typeof clipboardTable>) {
  const { from, to } = state.selection.main
  const line = state.doc.lineAt(from)
  const before = state.doc.sliceString(line.from, from)
  const after = state.doc.sliceString(to, state.doc.lineAt(to).to)
  // Preserve a link destination, including the selected "url" placeholder from Ctrl+K.
  if (/\]\([^)]*$/.test(before) || /<$/.test(before) && /^>/.test(after)) return null
  if (table) return placeTable(state, table.source)
  // Source editors may also provide syntax-highlighted HTML. Prefer their Markdown.
  const markdown = /^(?:#{1,6}\s|~~~|\x60{3}|[^\n]*\|[^\n]*\r?\n\|?\s*:?-{3,})/m.test(text)
    || /\*\*[^*\n]+\*\*|\[[^\]\n]+\]\([^)]+\)/.test(text)
  if (html && !markdown && !isUrl(text)) {
    const rich = webPaste(html)
    if (rich) {
      if (/^(?:#{1,6} |\||- |\d+\. |\x60{3})/m.test(rich)) {
        return (before ? "\n\n" : "") + rich + (after ? "\n\n" : "")
      }
      return rich
    }
  }
  if (markdown && !before && !after) return null
  if (text.trim().includes("\n") && (before || after)) {
    if (after || from !== to) return null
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

// Both the native paste event and the menu must target the same selected cell.
export function applySmartPaste(view: EditorView, text: string, html: string, sheetHint = false) {
  const { state } = view
  const { from, to } = state.selection.main
  if (!canTransform(state)) return false
  const table = clipboardTable(text, html, sheetHint)
  if (table && from === to && view.dom.classList.contains("is-live")) {
    const cell = findTableAt(state, from)
    if (cell && from < cell.to) return pasteCells(view, cell.from, cell.row, cell.col, table.values)
  }
  const insert = formatSelection(state, text, html, table)
  if (!insert) return false
  view.dispatch({
    changes: { from, to, insert },
    selection: { anchor: from + insert.length },
    userEvent: "input.paste",
    scrollIntoView: true,
  })
  return true
}

// Parse clipboard markup in an inert template. Copy only text and a small
// set of writing structures, never the original HTML or its attributes.
export function webPaste(html: string): string | null {
  if (!tableMarkup.test(html) && !/<(?:h[1-6]|ul|ol|a|b|i|strong|em|pre|p\b[^>]*(?:Mso(?:Heading|List)\w*|mso-outline-level)|span\b[^>]*font-weight)\b/i.test(html)) return null
  const template = document.createElement("template")
  // A selection can start inside a table and contain only tbody/tr fragments.
  template.innerHTML = /<tr\b/i.test(html) && !/<table\b/i.test(html) ? "<table>" + html + "</table>" : html
  const display = (el: Element) => (el as HTMLElement).style?.display
  const role = (el: Element) => el.getAttribute("role")
  const row = (el: Element) => role(el) === "row" || display(el) === "table-row"
  // Chromium often drops the outer grid when copying a selection. Group
  // adjacent semantic rows without consuming surrounding paragraphs.
  function children(parent: ParentNode): string {
    const parts: string[] = []
    let rows: string[][] = []
    function flush() {
      if (!rows.length) return
      parts.push(renderRows(rows))
      rows = []
    }
    for (const child of parent.childNodes) {
      if (child instanceof Element && row(child)) {
        const cells = Array.from(child.children).filter(cell =>
          /^(?:cell|gridcell|columnheader|rowheader)$/.test(role(cell) ?? "") || display(cell) === "table-cell")
        if (cells.length) {
          rows.push(cells.map(cellText))
          continue
        }
      }
      if (rows.length && (child.nodeType === Node.COMMENT_NODE || (child.nodeType === Node.TEXT_NODE && !child.textContent?.trim()))) continue
      flush()
      parts.push(convert(child))
    }
    flush()
    return parts.join("")
  }
  function cellText(cell: Element) {
    return children(cell).trim().replace(/[ \t]*\n+[ \t]*/g, "<br>").replace(/\|/g, "\\|")
  }
  function renderRows(rows: string[][]) {
    return "\n\n" + serializeTable(rows[0], [], rows.slice(1)) + "\n\n"
  }
  function convert(node: Node): string {
    if (node.nodeType === Node.TEXT_NODE) return (node.textContent ?? "").replace(/\s+/g, " ").replace(/([\\*_[\]<>])/g, "\\$1")
    if (!(node instanceof Element)) return ""
    const tag = node.tagName
    if (["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "IFRAME", "SVG", "FORM", "OBJECT", "HEAD"].includes(tag)) return ""
    if (tag === "IMG") return node.getAttribute("alt")?.replace(/([\\*_[\]<>])/g, "\\$1") ?? ""
    if (tag === "TABLE") {
      const rows = Array.from((node as HTMLTableElement).rows, tr => Array.from(tr.cells, cellText))
      return rows.some(cells => cells.length) ? renderRows(rows) : ""
    }
    if (tag === "BR") return "  \n"
    if (tag === "PRE") {
      const body = node.textContent ?? ""
      const fence = "`".repeat(Math.max(3, ...(body.match(/`+/g) ?? []).map(run => run.length + 1)))
      return "\n\n" + fence + "\n" + body + "\n" + fence + "\n\n"
    }
    const body = children(node)
    const content = body.trim()
    if (!content) return ""
    if (/^H[1-6]$/.test(tag)) return "\n\n" + "#".repeat(Number(tag[1])) + " " + content + "\n\n"
    if (tag === "P") {
      const level = /MsoHeading([1-6])/i.exec(node.className)?.[1]
        ?? /mso-outline-level:\s*([1-6])/i.exec(node.getAttribute("style") ?? "")?.[1]
      if (level) return "\n\n" + "#".repeat(Number(level)) + " " + content + "\n\n"
      if (/MsoListParagraph/i.test(node.className)) return "- " + content.replace(/^(?:[•·-]|\d+[.)])\s*/, "") + "\n"
    }
    if (tag === "SPAN" && /font-weight:\s*(bold|[6-9]00)/i.test(node.getAttribute("style") ?? "")) return "**" + content + "**"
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
      const prefix = list?.tagName === "OL" ? (Array.from(list.children).indexOf(node) + (list as HTMLOListElement).start) + ". " : "- "
      return prefix + content.replace(/\n+/g, "\n" + " ".repeat(prefix.length)) + "\n"
    }
    return body
  }
  return children(template.content).replace(/\n(?:[ \t]*\n)+/g, "\n\n").trim() || null
}
