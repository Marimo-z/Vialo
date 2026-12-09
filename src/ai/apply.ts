import { editorBridge } from "../editor/bridge"

export type ApplyResult = "replace" | "insert" | "none"

/** Write AI output into the active editor: replace selection when present, otherwise insert at caret. */
export function applyAiText(text: string, preferReplace = true): ApplyResult {
  const view = editorBridge.current?.view
  const trimmed = text
  if (!view || !trimmed) return "none"
  const selection = view.state.selection.main
  if (preferReplace && !selection.empty) {
    view.dispatch({
      changes: { from: selection.from, to: selection.to, insert: trimmed },
      selection: { anchor: selection.from, head: selection.from + trimmed.length },
    })
    view.focus()
    return "replace"
  }
  editorBridge.current?.insert(trimmed)
  view.focus()
  return "insert"
}
