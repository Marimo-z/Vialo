import { editorBridge } from "../editor/bridge"
import { useWorkspace } from "../store"

export type ApplyResult = "replace" | "insert" | "none"

export type AiTextRange = { from: number; to: number }

function usableRange(length: number, range: AiTextRange | undefined): AiTextRange | null {
  if (!range) return null
  if (range.from < 0 || range.to > length || range.to <= range.from) return null
  return range
}

/** Write AI output into the active editor. `range` is the selection captured when the request started. */
export function applyAiText(text: string, preferReplace = true, range?: AiTextRange): ApplyResult {
  if (useWorkspace.getState().readOnlyMode) return "none"
  const view = editorBridge.current?.view
  const trimmed = text
  if (!view || !trimmed) return "none"
  const selection = view.state.selection.main
  const captured = preferReplace ? usableRange(view.state.doc.length, range) : null
  const target = captured ?? (preferReplace && !selection.empty ? { from: selection.from, to: selection.to } : null)
  if (target) {
    view.dispatch({
      changes: { from: target.from, to: target.to, insert: trimmed },
      selection: { anchor: target.from, head: target.from + trimmed.length },
    })
    view.focus()
    return "replace"
  }
  editorBridge.current?.insert(trimmed)
  view.focus()
  return "insert"
}
