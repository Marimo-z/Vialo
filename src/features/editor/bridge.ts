import type { EditorView } from "@codemirror/view"
import type { AlertKind } from "./alerts"
import type { FenceInfo } from "./format"

export type EditorViewState = {
  cursor: number
  scrollTop: number
}

export type ContextMenuInfo = {
  table?: boolean
  spelling?: ReturnType<typeof import("./spelling").spellingAt>
  x: number
  y: number
  fence: FenceInfo | null
}

export type EditorHandle = {
  view: EditorView | null
  commitCell?(): void | Promise<void>
  getDocument(): { id: string; generation: number } | null
  open(spec: {
    plain: boolean
    id: string
    text: string
    sourceMode: boolean
    noteDir: string
    generation: number
    typewriter: boolean
    readOnly: boolean
    preview: { inlineMath: boolean; blockMath: boolean; mermaidDiagrams: boolean }
    autoPair: boolean
    smartPaste: boolean
    viewState?: EditorViewState | null
  }): void
  insert(text: string): void
  scrollTo(pos: number): void
  scrollToDocument(id: string, pos: number, scrollTop?: number): void
  getViewState(): EditorViewState
  undo(): void
  redo(): void
  cut(): void
  copy(): void
  paste(): void
  selectAll(): void
  moveLineUp(): void
  moveLineDown(): void
  copyAsMarkdown(): void
  copyAsHtml(): void
  copyAsPlain(): void
  pasteAsPlain(): void
  pickImage(): void
  insertTable(): void
  insertCodeBlock(language?: string): void
  insertMathBlock(): void
  clearHeading(): void
  clearInlineMarks(): void
  bold(): void
  italic(): void
  strike(): void
  code(): void
  link(): void
  heading(level: number): void
  quote(): void
  bullet(): void
  ordered(): void
  task(): void
  alert(kind: AlertKind): void
  rule(): void
  setTypewriter(on: boolean): void
  setSpellcheck(on: boolean): void
  setPreviewOptions(options: { inlineMath: boolean; blockMath: boolean; mermaidDiagrams: boolean }): void
  setBehavior(autoPair: boolean, smartPaste: boolean): void
  forget(id: string): void
  destroy(): void
}

export function flushCell(id?: string) {
  const editor = editorBridge.current
  if (editor?.commitCell && (!id || editor.getDocument()?.id === id)) return editor.commitCell()
}

export const editorBridge: {
  current: EditorHandle | null
  subscribe: (listener: () => void) => () => void
  notify: () => void
  onDoc: (id: string, text: string, line: number, docChanged: boolean) => void
  onImage: (file: File) => void
  onLink: (url: string) => void
  onContextMenu: (info: ContextMenuInfo) => void
} = {
  current: null,
  subscribe(listener) {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  },
  notify() {
    for (const listener of listeners) listener()
  },
  onDoc: () => undefined,
  onImage: () => undefined,
  onLink: () => undefined,
  onContextMenu: () => undefined,
}

const listeners = new Set<() => void>()

const editingCommands = new Set([
  "undo", "redo", "cut", "paste", "pastePlain", "lineUp", "lineDown",
  "h1", "h2", "h3", "h4", "h5", "h6", "paragraph", "quote", "bullet", "ordered", "task",
  "alertNote", "alertTip", "alertImportant", "alertWarning", "alertCaution", "rule",
  "bold", "italic", "strike", "code", "link", "clearMarks", "image", "table", "codeBlock", "mathBlock",
])

export function markdownCommand(id: string) {
  return ["source", "split", "export", "exportHtml", "exportPdf", "printDocument", "copyMd", "copyHtml"].includes(id)
    || (editingCommands.has(id) && !["undo", "redo", "cut", "paste", "pastePlain", "lineUp", "lineDown"].includes(id))
}

export function requiresEditing(id: string) {
  return editingCommands.has(id)
}
