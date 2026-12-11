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

export function alertSvg(kind: AlertKind): string {
  const paths: Record<AlertKind, string> = {
    NOTE: "M8 0a8 8 0 1 1 0 16A8 8 0 0 1 8 0ZM1.5 8a6.5 6.5 0 1 0 13 0 6.5 6.5 0 0 0-13 0Zm7-3.25v2.5a.75.75 0 0 1-1.5 0v-2.5a.75.75 0 0 1 1.5 0ZM8 11a1 1 0 1 1 0-2 1 1 0 0 1 0 2Z",
    TIP: "M8 1.5a4.25 4.25 0 0 0-2.76 7.5c.10.20.0.3.46.94V12a.75.75 0 0 0 1.5 0v-.5h1.5V12a.75.75 0 0 0 1.5 0v-2.06c.16-.3.32-.6.46-.94A4.25 4.25 0 0 0 8 1.5ZM6.5 13.25a.75.75 0 0 1 .75-.75h1.5a.75.75 0 0 1 0 1.5h-1.5a.75.75 0 0 1-.75-.75Z",
    IMPORTANT:
      "M0 1.75C0 .784.784 0 1.75 0h12.5C15.216 0 16 .784 16 1.75v9.5A1.75 1.75 0 0 1 14.25 13H8.06l-2.573 2.573A1.458 1.458 0 0 1 3 14.543V13H1.75A1.75 1.75 0 0 1 0 11.25Zm1.75-.25a.25.25 0 0 0-.25.25v9.5c0 .172.16.0.3.25h2a.75.75 0 0 1 .75.75v2.19l2.72-2.72a.749.749 0 0 1 .53-.22h6.5a.25.25 0 0 0 .25-.25v-9.5a.25.25 0 0 0-.25-.25Zm7 2.25v2.5a.75.75 0 0 1-1.5 0v-2.5a.75.75 0 0 1 1.5 0ZM9 9a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z",
    WARNING:
      "M6.457 1.047c.659-1.234 2.427-1.234 3.086 0l6.082 11.378A1.75 1.75 0 0 1 14.082 15H1.918a1.75 1.75 0 0 1-1.543-2.575ZM8.75 4.75v3.5a.75.75 0 0 1-1.5 0v-3.5a.75.75 0 0 1 1.5 0ZM9 11a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z",
    CAUTION:
      "M4.47.22A.749.749 0 0 1 5 0h6c.199 0 .389.079.53.22l4.25 4.25c.141.141.22.331.22.53v6a.749.749 0 0 1-.22.53l-4.25 4.25A.749.749 0 0 1 11 16H5a.749.749 0 0 1-.53-.22L.22 11.53A.749.749 0 0 1 0 11V5c0-.199.079-.389.22-.53ZM8 4a.75.75 0 0 1 .75.75v3.5a.75.75 0 0 1-1.5 0v-3.5A.75.75 0 0 1 8 4Zm0 8a1 1 0 1 1 0-2 1 1 0 0 1 0 2Z",
  }
  return `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="${paths[kind]}"/></svg>`
}
