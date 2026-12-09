import type { LineEnding } from "./api"

export type Doc = {
  text: string
  savedText: string
  lineEnding: LineEnding
  savedLineEnding: LineEnding
  cursorLine: number
  /** Character offset of the main caret; drives format-toolbar active state. */
  cursorHead: number
}

const docs = new Map<string, Doc>()
const listeners = new Set<() => void>()

function emit() {
  for (const listener of listeners) listener()
}

export const documents = {
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
  get(id: string | null): Doc | undefined {
    if (!id) return undefined
    return docs.get(id)
  },
  create(id: string, text: string, lineEnding: LineEnding) {
    docs.set(id, {
      text,
      savedText: text,
      lineEnding,
      savedLineEnding: lineEnding,
      cursorLine: 1,
      cursorHead: 0,
    })
    emit()
  },
  setText(id: string, text: string) {
    const doc = docs.get(id)
    if (!doc || doc.text === text) return
    doc.text = text
    emit()
  },
  setCursor(id: string, line: number, head = 0) {
    const doc = docs.get(id)
    if (!doc) return
    if (doc.cursorLine === line && doc.cursorHead === head) return
    doc.cursorLine = line
    doc.cursorHead = head
    emit()
  },
  markSaved(id: string, text: string) {
    const doc = docs.get(id)
    if (!doc) return
    doc.text = text
    doc.savedText = text
    doc.savedLineEnding = doc.lineEnding
    emit()
  },
  setLineEnding(id: string, lineEnding: LineEnding) {
    const doc = docs.get(id)
    if (!doc || doc.lineEnding === lineEnding) return
    doc.lineEnding = lineEnding
    emit()
  },
  replace(id: string, text: string, lineEnding: LineEnding, saved: boolean) {
    const doc = docs.get(id)
    if (!doc) return
    doc.text = text
    if (saved) {
      doc.savedText = text
      doc.savedLineEnding = lineEnding
    }
    doc.lineEnding = lineEnding
    emit()
  },
  isDirty(id: string) {
    const doc = docs.get(id)
    return !!doc && (doc.text !== doc.savedText || doc.lineEnding !== doc.savedLineEnding)
  },
  revert(id: string) {
    const doc = docs.get(id)
    if (!doc) return
    doc.text = doc.savedText
    doc.lineEnding = doc.savedLineEnding
    emit()
  },
  remove(id: string) {
    docs.delete(id)
    emit()
  },
}
