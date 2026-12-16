import { syntaxTree } from "@codemirror/language"
import type { EditorState, Transaction } from "@codemirror/state"
import { Decoration, type DecorationSet } from "@codemirror/view"

// Some widgets keep absolute document offsets for click handlers. Mapping
// their decoration alone would leave those offsets pointing at stale text.
const lastWidget = new WeakMap<DecorationSet, number>()

export function trackWidgets(set: DecorationSet, spans: { to: number; deco: Decoration }[]) {
  let end = -1
  for (const span of spans) if (span.deco.spec.widget) end = span.to
  lastWidget.set(set, end)
  return set
}

function proseLine(state: EditorState) {
  const { main, ranges } = state.selection
  if (!main.empty || ranges.length !== 1) return null
  const line = state.doc.lineAt(main.head)
  if (!/^[\p{L}][\p{L}\p{M}\p{N} ，。！？；：“”‘’、（）《》…—]*$/u.test(line.text)) return null
  const node = syntaxTree(state).resolveInner(line.from, 1)
  if (node.name !== "Paragraph" || node.parent?.name !== "Document" || node.firstChild) return null
  return line
}

export function incrementalProse(tr: Transaction, current: DecorationSet): DecorationSet | null {
  const before = proseLine(tr.startState)
  if (!before) return null
  const after = proseLine(tr.state)
  if (!after) return null
  if (tr.docChanged) {
    if (before.from !== after.from || tr.newDoc.lines !== tr.startState.doc.lines) return null
    const end = lastWidget.get(current)
    if (end === undefined || before.from <= end) return null
    let local = true
    tr.changes.iterChangedRanges((from, to) => {
      if (from <= before.from || to > before.to) local = false
    })
    if (!local) return null
    const mapped = current.map(tr.changes)
    lastWidget.set(mapped, end)
    return mapped
  }

  if (before.from === after.from) return current
  // Do not split a compound line decoration or a concealed block.
  let plain = true
  for (const line of [before, after]) {
    current.between(line.from, line.to, (from, to, deco) => {
      if (to < line.from || from > line.to) return
      if (deco.spec.class !== "vp-active" || from !== line.from) plain = false
    })
  }
  if (!plain) return null
  const moved = current.update({
    filterFrom: before.from,
    filterTo: before.from,
    filter: (from, _to, deco) => from !== before.from || deco.spec.class !== "vp-active",
    add: [Decoration.line({ class: "vp-active" }).range(after.from)],
  })
  const end = lastWidget.get(current)
  if (end !== undefined) lastWidget.set(moved, end)
  return moved
}
