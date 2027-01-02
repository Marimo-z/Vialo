import { historyField } from "@codemirror/commands"
import { Annotation, Compartment, Transaction, type EditorState, type ChangeSet } from "@codemirror/state"
import type { EditorView } from "@codemirror/view"

const sharedHistory = new Compartment()
export const mirrored = Annotation.define<boolean>()
type Copy = (id: string, generation: number, changes: ChangeSet, source: EditorState) => void
export const copies = new Set<Copy>()
const historyOf = (state: EditorState) => state.field(historyField)
export const histories = new Map<string, { generation: number; value: ReturnType<typeof historyOf> }>()
export function historyExtension(id: string, generation: number) {
  const saved = histories.get(id)
  return sharedHistory.of(saved?.generation === generation ? historyField.init(() => saved.value) : [])
}
export function syncHistory(state: EditorState, id: string, generation: number) {
  const saved = histories.get(id)
  if (saved?.generation === generation && historyOf(state) !== saved.value)
    return state.update({ effects: sharedHistory.reconfigure(historyField.init(() => saved.value)) }).state
  return state
}
export function replicate(id: string, generation: number, changes: ChangeSet, state: EditorState) {
  histories.set(id, { generation, value: historyOf(state) })
  if (copies.size > 1) for (const copy of copies) copy(id, generation, changes, state)
}
export function mirrorChange(state: EditorState, changes: ChangeSet, source: EditorState, view?: EditorView) {
  const transaction = state.update({
    changes,
    filter: false,
    annotations: [Transaction.addToHistory.of(false), mirrored.of(true)],
  })
  const history = historyOf(source)
  const reset = transaction.state.update({
    effects: sharedHistory.reconfigure(historyField.init(() => history)),
    annotations: mirrored.of(true),
  })
  view?.update([transaction, reset])
  return reset.state
}
