import { currentGroup } from "../workspace/panes"
import { isolateHistory } from "@codemirror/commands"
import { Transaction } from "@codemirror/state"
import { documents } from "../../shared/docs"
import { editorBridge } from "../editor/bridge"
import { activeReadOnly, useWorkspace } from "../workspace/store"

export type AiTextRange = { from: number; to: number }

export type AiSource = {
  paneToken?: number
  id: string
  generation: number
  text: string
  insertAt: number
  range?: AiTextRange
  chapter?: { title: string; documentName: string }
}

export type AiSnapshot = {
  selection: string
  document: string
  cursor: number
  source?: AiSource
}

export function editorSnapshot(range?: AiTextRange): AiSnapshot {
  const handle = editorBridge.current
  const origin = handle?.getDocument()
  const view = handle?.view
  const workspace = useWorkspace.getState()
  if (!origin || !view || origin.id !== workspace.activeId ||
      origin.generation !== (workspace.docGen[origin.id] ?? 0)) {
    return { selection: "", document: "", cursor: 0 }
  }
  const current = view.state.selection.main
  const target = range ?? (current.empty ? undefined : { from: current.from, to: current.to })
  const document = view.state.doc.toString()
  const cursor = target?.to ?? current.head
  return {
    selection: target ? document.slice(target.from, target.to) : "",
    document,
    cursor,
    source: { ...origin, paneToken:currentGroup().slots.find(v=>v.id===origin.id)?.token, text: document, range: target, insertAt: cursor },
  }
}

export function sourceStatus(source: AiSource | undefined) {
  const state = useWorkspace.getState()
  if (!source || !documents.get(source.id)) return "stale"
  if ((state.docGen[source.id] ?? 0) !== source.generation ||
      documents.get(source.id)?.text !== source.text) return "stale"
  if (state.activeId !== source.id || (source.paneToken!==undefined && !currentGroup().slots.some(v=>v.token===source.paneToken))) return "other"
  if (activeReadOnly(state)) return "readonly"
  return "ready"
}

export function applyAiText(text: string, action: "replace" | "insert", source?: AiSource): boolean {
  if (!text.trim() || !source || sourceStatus(source) !== "ready") return false
  const handle = editorBridge.current
  const view = handle?.view
  const loaded = handle?.getDocument()
  if (!view || view.state.readOnly || loaded?.id !== source.id ||
      loaded.generation !== source.generation || view.state.doc.toString() !== source.text) return false

  const range = action === "replace" ? source.range : { from: source.insertAt, to: source.insertAt }
  if (!range || range.from < 0 || range.to < range.from || range.to > view.state.doc.length) return false
  const normalized = text.replace(/\r\n?/g, "\n")
  const insert = source.chapter && action === "replace"
    ? normalized.replace(/^(?:[ \t]*\n)+|(?:\n[ \t]*)+$/g, "")
    : normalized
  const end = range.from + insert.length
  view.dispatch({
    changes: { ...range, insert },
    selection: { anchor: action === "replace" ? range.from : end, head: end },
    annotations: [Transaction.userEvent.of("input.ai"), isolateHistory.of("full")],
    scrollIntoView: true,
  })
  view.focus()
  return true
}
