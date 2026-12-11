import type { EditorView } from "@codemirror/view"
import type { AlertKind } from "./alerts"
import type { FenceInfo } from "./format"

export type EditorViewState = {
  cursor: number
  scrollTop: number
}

export type ContextMenuInfo = {
  x: number
  y: number
  fence: FenceInfo | null
}

export type EditorHandle = {
  view: EditorView | null
  open(spec: {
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
  scrollToDocument(id: string, pos: number): void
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
  setReadOnly(on: boolean): void
  setSpellcheck(on: boolean): void
  setPreviewOptions(options: { inlineMath: boolean; blockMath: boolean; mermaidDiagrams: boolean }): void
  setBehavior(autoPair: boolean, smartPaste: boolean): void
  forget(id: string): void
  destroy(): void
}

export const editorBridge: {
  current: EditorHandle | null
  onDoc: (id: string, text: string, line: number, docChanged: boolean) => void
  onImage: (file: File) => void
  onLink: (url: string) => void
  onContextMenu: (info: ContextMenuInfo) => void
} = {
  current: null,
  onDoc: () => undefined,
  onImage: () => undefined,
  onLink: () => undefined,
  onContextMenu: () => undefined,
}
