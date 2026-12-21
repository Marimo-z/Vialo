import type { EditorView } from "@codemirror/view"

export const ALERT_KINDS = ["NOTE", "TIP", "IMPORTANT", "WARNING", "CAUTION"] as const
export type AlertKind = (typeof ALERT_KINDS)[number]

export const ALERT_LABELS: Record<AlertKind, string> = {
  NOTE: "Note",
  TIP: "Tip",
  IMPORTANT: "Important",
  WARNING: "Warning",
  CAUTION: "Caution",
}

const ALERT_MARKER = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?:\s|$)/i
const ALERT_LINE = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*$/i

/** Detect an alert marker at the start of blockquote content (may include body lines). */
export function parseAlertKind(text: string): AlertKind | null {
  const match = ALERT_MARKER.exec(text.trimStart())
  return match ? (match[1].toUpperCase() as AlertKind) : null
}

/** Detect an alert title on a single quoted source line (`> [!NOTE]`). */
export function parseAlertKindFromQuotedLine(line: string): AlertKind | null {
  const match = ALERT_LINE.exec(line.replace(/^>\s?/, "").trim())
  return match ? (match[1].toUpperCase() as AlertKind) : null
}

export function isAlertKind(value: string): value is AlertKind {
  return (ALERT_KINDS as readonly string[]).includes(value)
}

function canEdit(view: EditorView): boolean {
  return !view.state.readOnly
}

/** Insert a GitHub-flavored alert block (`> [!NOTE]` …). */
export function insertAlert(view: EditorView, kind: AlertKind): boolean {
  if (!canEdit(view)) return false
  const selection = view.state.selection.main
  const selected = view.state.doc.sliceString(selection.from, selection.to)
  const before = selection.from > 0 ? view.state.doc.sliceString(Math.max(0, selection.from - 2), selection.from) : "\n\n"
  let prefix = ""
  if (selection.from > 0) {
    if (!before.endsWith("\n")) prefix = "\n\n"
    else if (!before.endsWith("\n\n") && before !== "\n") prefix = "\n"
  }

  let insert: string
  let cursor: number
  if (selected) {
    const quoted = selected
      .replace(/\r\n/g, "\n")
      .replace(/\r/g, "\n")
      .split("\n")
      .map((line) => `> ${line}`)
      .join("\n")
    insert = `${prefix}> [!${kind}]\n${quoted}\n`
    cursor = selection.from + insert.length
  } else {
    insert = `${prefix}> [!${kind}]\n> `
    cursor = selection.from + insert.length
  }

  view.dispatch({
    changes: { from: selection.from, to: selection.to, insert },
    selection: { anchor: cursor },
  })
  return true
}

// Share the outline and optical weight across live preview and exported Markdown.
const alertPaths: Record<AlertKind, string> = {
  NOTE: "M12 2.5a9.5 9.5 0 1 0 0 19 9.5 9.5 0 1 0 0-19Z M12 7.5v.1 M12 11v5.5",
  TIP: "M9 16.5c0-3-4-3.5-4-8a7 7 0 0 1 14 0c0 4.5-4 5-4 8Z M9.5 19.5h5 M11 22h2",
  IMPORTANT: "M5 3h14a2.5 2.5 0 0 1 2.5 2.5v10A2.5 2.5 0 0 1 19 18h-8l-5 4v-4H5a2.5 2.5 0 0 1-2.5-2.5v-10A2.5 2.5 0 0 1 5 3Z M12 7v4 M12 14v.1",
  WARNING: "M10.3 4.2a1.95 1.95 0 0 1 3.4 0l8 14a1.95 1.95 0 0 1-1.7 2.9H4a1.95 1.95 0 0 1-1.7-2.9Z M12 9v4.5 M12 17v.1",
  CAUTION: "M8 2.5h8L21.5 8v8L16 21.5H8L2.5 16V8Z M12 7.5V13 M12 16.5v.1",
}

export function alertSvg(kind: AlertKind): string {
  return `<svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${alertPaths[kind]}"/></svg>`
}
