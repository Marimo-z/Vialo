import { moveLineDown, moveLineUp, redo, selectAll, undo } from "@codemirror/commands"
import type { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { useEffect, useRef } from "react"
import { documents } from "../docs"
import { editorBridge, type EditorHandle, type EditorViewState } from "../editor/bridge"
import {
  copyAsHtml,
  copyAsMarkdown,
  copyAsPlain,
  copySelection,
  cutSelection,
  pasteAsPlain,
  pasteClipboard,
  pickImageFile,
} from "../editor/clipboard"
import {
  clearHeading,
  clearInlineMarks,
  insertCodeBlock,
  insertHorizontalRule,
  insertLink,
  insertMathBlock,
  insertTable,
  setHeading,
  toggleBold,
  toggleBullet,
  toggleInlineCode,
  toggleItalic,
  toggleOrdered,
  toggleQuote,
  toggleStrike,
  toggleTask,
} from "../editor/format"
import type { PreviewOptions } from "../editor/livePreview"
import { tableEditEffect } from "../editor/tableOps"
import { createState, editorExtensions, modeEffects, spellcheckCompartment, spellcheckExtension } from "../editor/setup"
import { useWorkspace } from "../store"

type OpenSpec = {
  id: string
  text: string
  sourceMode: boolean
  noteDir: string
  generation: number
  typewriter: boolean
  readOnly: boolean
  preview: PreviewOptions
  autoPair: boolean
  smartPaste: boolean
  viewState?: EditorViewState | null
}

function createHandle(parent: HTMLElement): EditorHandle {
  const states = new Map<string, EditorState>()
  const generations = new Map<string, number>()
  const scrolls = new Map<string, number>()
  let currentId: string | null = null
  let sourceMode = false
  let noteDir = ""
  let typewriter = false
  let readOnly = false
  let autoPair = true
  let smartPaste = true
  let preview: PreviewOptions = { inlineMath: true, blockMath: true, mermaidDiagrams: true }
  const listener = EditorView.updateListener.of((update) => {
    if (!currentId) return
    states.set(currentId, update.state)
    const line = update.state.doc.lineAt(update.state.selection.main.head).number
    // Selection-only moves only need the line; skip allocating the full document string.
    const text = update.docChanged ? update.state.doc.toString() : ""
    editorBridge.onDoc(currentId, text, line, update.docChanged)
  })
  const view = new EditorView({ parent, state: createState("", editorExtensions(listener)) })
  return {
    view,
    open(spec: OpenSpec) {
      if (currentId && currentId !== spec.id) {
        scrolls.set(currentId, view.scrollDOM.scrollTop)
      }
      if (generations.get(spec.id) !== spec.generation) {
        states.delete(spec.id)
        scrolls.delete(spec.id)
        generations.set(spec.id, spec.generation)
      }
      let state = states.get(spec.id)
      if (!state) {
        state = createState(spec.text, editorExtensions(listener))
        states.set(spec.id, state)
      }
      currentId = spec.id
      sourceMode = spec.sourceMode
      noteDir = spec.noteDir
      typewriter = spec.typewriter
      readOnly = spec.readOnly
      preview = spec.preview
      autoPair = spec.autoPair
      smartPaste = spec.smartPaste
      if (view.state !== state) view.setState(state)
      view.dispatch({
        effects: [
          ...modeEffects(sourceMode, noteDir, typewriter, preview, autoPair, smartPaste, readOnly),
          spellcheckCompartment.reconfigure(spellcheckExtension(useWorkspace.getState().spellcheck)),
        ],
      })
      if (spec.viewState) {
        const cursor = Math.max(0, Math.min(spec.viewState.cursor, view.state.doc.length))
        view.dispatch({ selection: { anchor: cursor } })
        view.scrollDOM.scrollTop = spec.viewState.scrollTop
        scrolls.set(spec.id, spec.viewState.scrollTop)
      } else {
        // New notes (and tabs without a remembered view) must start at the top;
        // CodeMirror keeps the previous scrollDOM position across setState.
        view.scrollDOM.scrollTop = scrolls.get(spec.id) ?? 0
      }
      view.focus()
    },
    insert(text) {
      const selection = view.state.selection.main
      view.dispatch({
        changes: { from: selection.from, to: selection.to, insert: text },
        selection: { anchor: selection.from + text.length },
      })
      view.focus()
    },
    scrollTo(pos) {
      const clamped = Math.max(0, Math.min(pos, view.state.doc.length))
      view.dispatch({
        selection: { anchor: clamped },
        effects: EditorView.scrollIntoView(clamped, { y: "center" }),
      })
      view.focus()
    },
    getViewState() {
      return {
        cursor: view.state.selection.main.head,
        scrollTop: view.scrollDOM.scrollTop,
      }
    },
    undo() {
      undo(view)
    },
    redo() {
      redo(view)
    },
    cut() {
      void cutSelection(view)
    },
    copy() {
      void copySelection(view)
    },
    paste() {
      void pasteClipboard(view, smartPaste)
    },
    selectAll() {
      selectAll(view)
    },
    moveLineUp() {
      moveLineUp(view)
    },
    moveLineDown() {
      moveLineDown(view)
    },
    copyAsMarkdown() {
      void copyAsMarkdown(view)
    },
    copyAsHtml() {
      void copyAsHtml(view)
    },
    copyAsPlain() {
      void copyAsPlain(view)
    },
    pasteAsPlain() {
      void pasteAsPlain(view)
    },
    pickImage() {
      pickImageFile((file) => editorBridge.onImage(file))
    },
    insertTable() {
      insertTable(view)
    },
    insertCodeBlock(language = "") {
      insertCodeBlock(view, language)
    },
    insertMathBlock() {
      insertMathBlock(view)
    },
    clearHeading() {
      clearHeading(view)
    },
    clearInlineMarks() {
      clearInlineMarks(view)
    },
    bold() {
      toggleBold(view)
    },
    italic() {
      toggleItalic(view)
    },
    strike() {
      toggleStrike(view)
    },
    code() {
      toggleInlineCode(view)
    },
    link() {
      insertLink(view)
    },
    heading(level) {
      setHeading(view, level)
    },
    quote() {
      toggleQuote(view)
    },
    bullet() {
      toggleBullet(view)
    },
    ordered() {
      toggleOrdered(view)
    },
    task() {
      toggleTask(view)
    },
    rule() {
      insertHorizontalRule(view)
    },
    setTypewriter(on) {
      typewriter = on
      view.dispatch({ effects: modeEffects(sourceMode, noteDir, typewriter, preview, autoPair, smartPaste, readOnly) })
    },
    setReadOnly(on) {
      readOnly = on
      view.dispatch({
        effects: [
          ...modeEffects(sourceMode, noteDir, typewriter, preview, autoPair, smartPaste, readOnly),
          ...(on ? [tableEditEffect.of(null)] : []),
        ],
      })
    },
    setSpellcheck(on) {
      view.dispatch({ effects: spellcheckCompartment.reconfigure(spellcheckExtension(on)) })
    },
    setPreviewOptions(options) {
      preview = options
      view.dispatch({ effects: modeEffects(sourceMode, noteDir, typewriter, preview, autoPair, smartPaste, readOnly) })
    },
    setBehavior(nextAutoPair, nextSmartPaste) {
      autoPair = nextAutoPair
      smartPaste = nextSmartPaste
      view.dispatch({ effects: modeEffects(sourceMode, noteDir, typewriter, preview, autoPair, smartPaste, readOnly) })
    },
    forget(id) {
      states.delete(id)
      generations.delete(id)
      scrolls.delete(id)
    },
    destroy() {
      view.destroy()
    },
  }
}

export function EditorPane({
  id,
  sourceMode,
  noteDir,
  generation,
}: {
  id: string
  sourceMode: boolean
  noteDir: string
  generation: number
}) {
  const host = useRef<HTMLDivElement>(null)
  const handle = useRef<EditorHandle | null>(null)
  const typewriter = useWorkspace((state) => state.typewriterMode)
  const readOnly = useWorkspace((state) => state.readOnlyMode)
  const inlineMath = useWorkspace((state) => state.inlineMath)
  const blockMath = useWorkspace((state) => state.blockMath)
  const mermaidDiagrams = useWorkspace((state) => state.mermaidDiagrams)
  const autoPair = useWorkspace((state) => state.autoPair)
  const smartPaste = useWorkspace((state) => state.smartPaste)
  const restoredKey = useRef<string | null>(null)

  useEffect(() => {
    if (!host.current) return
    const next = createHandle(host.current)
    handle.current = next
    editorBridge.current = next
    return () => {
      next.destroy()
      if (editorBridge.current === next) editorBridge.current = null
    }
  }, [])

  useEffect(() => {
    const doc = documents.get(id)
    if (!doc) return
    const path = useWorkspace.getState().tabs.find((tab) => tab.id === id)?.path ?? null
    const key = `${id}:${generation}`
    const shouldRestore = restoredKey.current !== key
    const viewState = shouldRestore && path ? useWorkspace.getState().tabViews[path] ?? null : null
    handle.current?.open({
      id,
      text: doc.text,
      sourceMode,
      noteDir,
      generation,
      typewriter,
      readOnly,
      preview: { inlineMath, blockMath, mermaidDiagrams },
      autoPair,
      smartPaste,
      viewState,
    })
    restoredKey.current = key
  }, [
    generation,
    id,
    noteDir,
    sourceMode,
    typewriter,
    readOnly,
    inlineMath,
    blockMath,
    mermaidDiagrams,
    autoPair,
    smartPaste,
  ])

  return <div className={readOnly ? "editor-host is-readonly" : "editor-host"} ref={host} />
}
