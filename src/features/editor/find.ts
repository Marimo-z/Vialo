import { isolateHistory } from "@codemirror/commands"
import { RegExpCursor, SearchCursor } from "@codemirror/search"
import { StateEffect, StateField } from "@codemirror/state"
import { Decoration, EditorView, ViewPlugin, type DecorationSet, type ViewUpdate } from "@codemirror/view"
import { searchRanges } from "../../shared/lib/search"

export type FindQuery = {
  query: string
  caseSensitive: boolean
  regexp: boolean
}

export function collectMatches(view: EditorView, query: FindQuery): { from: number; to: number }[] | null {
  if (!query.query) return []
  const doc = view.state.doc
  try {
    const matches: { from: number; to: number }[] = []
    if (query.regexp) {
      const cursor = new RegExpCursor(doc, query.query, { ignoreCase: !query.caseSensitive }, 0, doc.length)
      while (!cursor.next().done) matches.push({ from: cursor.value.from, to: cursor.value.to })
      return matches
    }
    const cursor = new SearchCursor(
      doc,
      query.query,
      0,
      doc.length,
      query.caseSensitive ? undefined : (value) => value.toLowerCase(),
    )
    while (!cursor.next().done) matches.push({ from: cursor.value.from, to: cursor.value.to })
    return matches
  } catch {
    return null
  }
}

export const setFindHighlightsEffect = StateEffect.define<{ matches: { from: number; to: number }[]; active: number } | null>()

const findMatchMark = Decoration.mark({ class: "find-match" })
const findMatchActiveMark = Decoration.mark({ class: "find-match find-match-active" })

function highlightSet(spec: { matches: { from: number; to: number }[]; active: number } | null, docLength: number): DecorationSet {
  if (!spec?.matches.length) return Decoration.none
  const ranges = spec.matches
    .map((match, index) => ({
      from: Math.max(0, Math.min(match.from, docLength)),
      to: Math.max(0, Math.min(match.to, docLength)),
      active: index === spec.active,
    }))
    .filter((match) => match.to > match.from)
    .sort((a, b) => a.from - b.from || a.to - b.to)
  const marks = []
  let end = -1
  for (const range of ranges) {
    if (range.from < end) continue
    const deco = range.active ? findMatchActiveMark : findMatchMark
    marks.push(deco.range(range.from, range.to))
    end = range.to
  }
  return Decoration.set(marks, true)
}

const findHighlightField = StateField.define<DecorationSet>({
  create() {
    return Decoration.none
  },
  update(value, transaction) {
    for (const effect of transaction.effects) {
      if (!effect.is(setFindHighlightsEffect)) continue
      return highlightSet(effect.value, transaction.state.doc.length)
    }
    if (transaction.docChanged) return value.map(transaction.changes)
    return value
  },
  provide: (field) => EditorView.decorations.from(field),
})

export const setWorkspaceQuery = StateEffect.define<string>()

const workspaceHighlights = ViewPlugin.fromClass(class {
  query = ""
  decorations = Decoration.none

  update(update: ViewUpdate) {
    const previous = this.query
    for (const transaction of update.transactions) {
      for (const effect of transaction.effects) {
        if (effect.is(setWorkspaceQuery)) this.query = effect.value
      }
    }
    if (!this.query) {
      this.decorations = Decoration.none
      return
    }
    if (previous === this.query && !update.docChanged && !update.viewportChanged && !update.selectionSet) return
    const { doc, selection } = update.state
    const cursor = selection.main.head
    const marks = []
    for (const { from, to } of update.view.visibleRanges) {
      const text = doc.sliceString(from, to)
      for (const match of searchRanges(text, this.query)) {
        const start = from + match.from
        const end = from + match.to
        const mark = cursor >= start && cursor < end ? findMatchActiveMark : findMatchMark
        marks.push(mark.range(start, end))
      }
    }
    this.decorations = Decoration.set(marks)
  }
}, { decorations: plugin => plugin.decorations })

export function findHighlight() {
  return [findHighlightField, workspaceHighlights]
}

export function replaceMatches(view: EditorView, matches: { from: number; to: number }[], replacement: string, only?: { from: number; to: number }) {
  if (view.state.readOnly) return
  const changes = (only ? matches.filter((match) => match.from === only.from && match.to === only.to) : matches).map((match) => ({
    from: match.from,
    to: match.to,
    insert: replacement,
  }))
  if (!changes.length) return
  const first = changes[0]
  view.dispatch({
    changes,
    annotations: isolateHistory.of("full"),
    selection: only ? { anchor: first.from + replacement.length } : undefined,
  })
}
