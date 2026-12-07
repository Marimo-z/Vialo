import { RegExpCursor, SearchCursor } from "@codemirror/search"
import type { EditorView } from "@codemirror/view"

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

export function replaceMatches(view: EditorView, matches: { from: number; to: number }[], replacement: string, only?: { from: number; to: number }) {
  const changes = (only ? matches.filter((match) => match.from === only.from && match.to === only.to) : matches).map((match) => ({
    from: match.from,
    to: match.to,
    insert: replacement,
  }))
  if (!changes.length) return
  const first = changes[0]
  view.dispatch({
    changes,
    selection: only ? { anchor: first.from + replacement.length } : undefined,
  })
}
