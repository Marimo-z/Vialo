import { syntaxTree } from "@codemirror/language"
import { Facet, type EditorState, type Transaction } from "@codemirror/state"
import { Decoration, type DecorationSet, type WidgetType } from "@codemirror/view"

// The large-prose grammar compartment removes this marker on the first structural edit.
export const unformattedProse = Facet.define<boolean, boolean>({ combine: values => values.some(Boolean) })

// Some widgets keep absolute document offsets for click handlers. Mapping
// their decoration alone would leave those offsets pointing at stale text.
type Span = { from: number; to: number; deco: Decoration }
const widgets = new WeakMap<DecorationSet, Span[]>()

export function trackWidgets(set: DecorationSet, spans: Span[]) {
  widgets.set(set, spans.filter(span => span.deco.spec.widget))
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

export function incrementalProse(tr: Transaction, current: DecorationSet, shift: (widget: WidgetType, delta: number) => WidgetType): DecorationSet | null {
  const before = proseLine(tr.startState)
  if (!before) return null
  const after = proseLine(tr.state)
  if (!after) return null
  if (tr.docChanged) {
    if (before.from !== after.from || tr.newDoc.lines !== tr.startState.doc.lines) return null
    const spans = widgets.get(current)
    if (!spans || spans.some(span => span.from <= before.to && span.to >= before.from)) return null
    let local = true
    tr.changes.iterChangedRanges((from, to) => {
      if (from < before.from || to > before.to) local = false
    })
    if (!local) return null
    let mapped = current.map(tr.changes)
    const delta = after.to - before.to
    const removed = new Set<Decoration>()
    const add = []
    const next: Span[] = []
    for (const span of spans) {
      if (!delta || span.to < before.from) {
        next.push(span)
        continue
      }
      let { deco } = span
      const from = span.from + delta, to = span.to + delta
      const widget = shift(deco.spec.widget, delta)
      if (widget !== deco.spec.widget) {
        removed.add(deco)
        deco = Decoration.replace({ ...deco.spec, widget })
        add.push(deco.range(from, to))
      }
      next.push({ from, to, deco })
    }
    if (add.length) mapped = mapped.update({
      filter: (_from, _to, deco) => !removed.has(deco), add, sort: true,
    })
    widgets.set(mapped, next)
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
  const spans = widgets.get(current)
  if (spans) widgets.set(moved, spans)
  return moved
}
