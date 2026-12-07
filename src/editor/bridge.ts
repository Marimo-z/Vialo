import type { EditorView } from "@codemirror/view"

export type EditorHandle = {
  view: EditorView | null
  open(spec: {
    id: string
    text: string
    sourceMode: boolean
    noteDir: string
    generation: number
    typewriter: boolean
    preview: { inlineMath: boolean; blockMath: boolean; mermaidDiagrams: boolean }
  }): void
  insert(text: string): void
  scrollTo(pos: number): void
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
  rule(): void
  setTypewriter(on: boolean): void
  setPreviewOptions(options: { inlineMath: boolean; blockMath: boolean; mermaidDiagrams: boolean }): void
  forget(id: string): void
  destroy(): void
}

export const editorBridge: {
  current: EditorHandle | null
  onDoc: (id: string, text: string, line: number, docChanged: boolean) => void
  onImage: (file: File) => void
  onLink: (url: string) => void
} = {
  current: null,
  onDoc: () => undefined,
  onImage: () => undefined,
  onLink: () => undefined,
}
