import type { EditorView } from "@codemirror/view"

function wrap(view: EditorView, before: string, after = before): boolean {
  const selection = view.state.selection.main
  const text = view.state.doc.sliceString(selection.from, selection.to)
  if (selection.empty) {
    view.dispatch({
      changes: { from: selection.from, insert: before + after },
      selection: { anchor: selection.from + before.length },
    })
    return true
  }
  const wrapped = text.startsWith(before) && text.endsWith(after) && text.length >= before.length + after.length
  if (wrapped) {
    const inner = text.slice(before.length, text.length - after.length)
    view.dispatch({
      changes: { from: selection.from, to: selection.to, insert: inner },
      selection: { anchor: selection.from, head: selection.from + inner.length },
    })
    return true
  }
  view.dispatch({
    changes: { from: selection.from, to: selection.to, insert: before + text + after },
    selection: { anchor: selection.from + before.length, head: selection.to + before.length },
  })
  return true
}

function selectedLines(view: EditorView) {
  const selection = view.state.selection.main
  const start = view.state.doc.lineAt(selection.from).number
  const end = view.state.doc.lineAt(selection.to).number
  const lines = []
  for (let number = start; number <= end; number += 1) lines.push(view.state.doc.line(number))
  return lines
}

function toggleLinePrefix(view: EditorView, prefix: string, pattern: RegExp) {
  const lines = selectedLines(view)
  const allOn = lines.every((line) => pattern.test(line.text))
  const changes = lines.map((line) => {
    if (allOn) {
      return { from: line.from, to: line.to, insert: line.text.replace(pattern, "") }
    }
    const stripped = line.text.replace(/^#{1,6}[ \t]+/, "").replace(/^>\s?/, "").replace(/^([-*+]|\d+\.)\s+(\[[ xX]\]\s+)?/, "")
    return { from: line.from, to: line.to, insert: `${prefix}${stripped}` }
  })
  view.dispatch({ changes })
  return true
}

export function toggleBold(view: EditorView): boolean {
  return wrap(view, "**")
}

export function toggleItalic(view: EditorView): boolean {
  return wrap(view, "*")
}

export function toggleStrike(view: EditorView): boolean {
  return wrap(view, "~~")
}

export function toggleInlineCode(view: EditorView): boolean {
  return wrap(view, "`")
}

export function insertLink(view: EditorView): boolean {
  const selection = view.state.selection.main
  const text = view.state.doc.sliceString(selection.from, selection.to) || "text"
  const insert = `[${text}](url)`
  const urlStart = selection.from + text.length + 3
  view.dispatch({
    changes: { from: selection.from, to: selection.to, insert },
    selection: { anchor: urlStart, head: urlStart + 3 },
  })
  return true
}

export function setHeading(view: EditorView, level: number): boolean {
  const line = view.state.doc.lineAt(view.state.selection.main.head)
  const stripped = line.text.replace(/^#{1,6}[ \t]+/, "").replace(/\s+#+\s*$/, "")
  const current = /^(#{1,6})[ \t]+/.exec(line.text)
  const next =
    current && current[1].length === level
      ? stripped
      : `${"#".repeat(level)} ${stripped}`.trimEnd()
  view.dispatch({
    changes: { from: line.from, to: line.to, insert: next },
    selection: { anchor: line.from + next.length },
  })
  return true
}

export function toggleQuote(view: EditorView): boolean {
  return toggleLinePrefix(view, "> ", /^>\s?/)
}

export function toggleBullet(view: EditorView): boolean {
  return toggleLinePrefix(view, "- ", /^[-*+]\s+/)
}

export function toggleOrdered(view: EditorView): boolean {
  return toggleLinePrefix(view, "1. ", /^\d+\.\s+/)
}

export function toggleTask(view: EditorView): boolean {
  return toggleLinePrefix(view, "- [ ] ", /^[-*+]\s+\[[ xX]\]\s+/)
}

export function insertHorizontalRule(view: EditorView): boolean {
  const line = view.state.doc.lineAt(view.state.selection.main.head)
  const insert = `${line.from === 0 || line.text === "" ? "" : "\n"}\n---\n\n`
  view.dispatch({
    changes: { from: line.to, insert },
    selection: { anchor: line.to + insert.length },
  })
  return true
}
