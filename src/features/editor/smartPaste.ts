import type { EditorState } from "@codemirror/state"
import { inCode } from "./writing"

export function isUrl(text: string): boolean {
  const value = text.trim()
  if (!value || /\s/.test(value)) return false
  return /^(https?:\/\/|mailto:|www\.)/i.test(value)
}

export function formatSmartPaste(text: string, selected: string): string | null {
  const raw = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n")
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
  if (text.trim().includes("\n") && (before || after)) return null
  return formatSmartPaste(text, state.doc.sliceString(from, to))
}
