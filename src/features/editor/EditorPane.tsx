import { copies, mirrorChange, mirrored, replicate, historyExtension, syncHistory } from "./mirror"
import { handles, usePanes } from "../workspace/panes"
import { isPlain, isViewer } from "../../shared/textFiles"
import { moveLineDown, moveLineUp, redo, selectAll, undo } from "@codemirror/commands"
import type { EditorState, StateEffect } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { useLayoutEffect, useRef } from "react"
import { GUIDE_ID } from "../../app/guide"
import { setWorkspaceQuery } from "./find"
import { guideExamples, guidePosition } from "./guideExamples"
import { documents } from "../../shared/docs"
import { editorBridge, type EditorHandle, type EditorViewState } from "./bridge"
import { applyScrollTop } from "./scrollRestore"
import {
  copyAsHtml,
  copyAsMarkdown,
  copyAsPlain,
  copySelection,
  cutSelection,
  pasteAsPlain,
  pasteClipboard,
  pickImageFile,
} from "./clipboard"
import { insertAlert } from "./alerts"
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
} from "./format"
import { commitPendingTable, type PreviewOptions } from "./livePreview"
import { tableEditEffect } from "./tableOps"
import { recordJump } from "../workspace/navigation"
import { createState, editorExtensions, modeEffects, spellcheckCompartment, spellcheckExtension } from "./setup"
import { activeReadOnly, sidebarHidden, useWorkspace } from "../workspace/store"

type OpenSpec = {
  plain: boolean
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

function createHandle(parent: HTMLElement, pane:number): EditorHandle {
  const states = new Map<string, EditorState>()
  const generations = new Map<string, number>()
  const scrolls = new Map<string, number>()
  const snapshots = new Map<string, StateEffect<unknown>>()
  let currentId: string | null = null
  let pendingJump: { id: string; pos: number; scrollTop?: number } | null = null
  let plain = false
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
    if (update.transactions.some(tr=>tr.annotation(mirrored))) return
    if (update.docChanged) replicate(currentId,generations.get(currentId)!,update.changes,update.state)
    if (!update.docChanged && editorBridge.current?.view!==update.view) return
    const line = update.state.doc.lineAt(update.state.selection.main.head).number
    // Selection-only moves only need the line; skip allocating the full document string.
    const text = update.docChanged ? update.state.doc.toString() : ""
    editorBridge.onDoc(currentId, text, line, update.docChanged)
    editorBridge.notify()
  })
  const view = new EditorView({ parent, state: createState("", editorExtensions(listener)) })

  const copy: Parameters<typeof copies.add>[0] = (id,generation,changes,source) => {
    const state=states.get(id)
    if(!state || state===source || generations.get(id)!==generation)return
    states.set(id,mirrorChange(state,changes,source,currentId===id?view:undefined))
  }
  copies.add(copy)
  function rememberScroll(id: string) {
    scrolls.set(id, view.scrollDOM.scrollTop)
    snapshots.set(id, view.scrollSnapshot())
  }

  return {
    view,
    commitCell: () => commitPendingTable(view),
    getDocument() {
      return currentId ? { id: currentId, generation: generations.get(currentId) ?? 0 } : null
    },
    open(spec: OpenSpec) {
      const switching = spec.id !== currentId
      if (switching && currentId) commitPendingTable(view)
      const restoreFocus = switching && !document.activeElement?.matches("input, textarea, [contenteditable=true]:not(.cm-content), [role=dialog] *")
      if (switching && currentId === GUIDE_ID && generations.has(currentId)) guidePosition(currentId, view)
      if (currentId) rememberScroll(currentId)
      if (generations.get(spec.id) !== spec.generation) {
        states.delete(spec.id)
        scrolls.delete(spec.id)
        snapshots.delete(spec.id)
        generations.set(spec.id, spec.generation)
      }
      plain = spec.plain
      const hadState = states.has(spec.id)
      let state = states.get(spec.id)
      if (!state) {
        const extensions = editorExtensions(listener, spec.text, plain, spec.noteDir)
        extensions.push(historyExtension(spec.id,spec.generation))
        if (spec.id === GUIDE_ID) extensions.push(guideExamples(spec.text))
        state = createState(spec.text, extensions)
        states.set(spec.id, state)
      }
      state=syncHistory(state,spec.id,spec.generation)
      currentId = spec.id
      sourceMode = spec.sourceMode
      noteDir = spec.noteDir
      typewriter = spec.typewriter
      readOnly = spec.readOnly
      preview = spec.preview
      autoPair = spec.autoPair
      smartPaste = spec.smartPaste
      if (view.state !== state) view.setState(state)

      const snapshot = snapshots.get(spec.id)
      const effects = [
        ...modeEffects(sourceMode, noteDir, typewriter, preview, autoPair, smartPaste, readOnly, plain),
        ...(readOnly ? [tableEditEffect.of(null)] : []),
        ...(plain ? [] : [spellcheckCompartment.reconfigure(spellcheckExtension(useWorkspace.getState().spellcheck))]),
        ...(snapshot ? [snapshot] : []),
      ]
      // Fresh documents need the session cursor; cached tabs already carry it.
      // Never scrollIntoView here — that would discard the saved viewport.
      if (!hadState && spec.viewState) {
        const cursor = Math.max(0, Math.min(spec.viewState.cursor, view.state.doc.length))
        view.dispatch({ effects, selection: { anchor: cursor }, scrollIntoView: false })
      } else {
        view.dispatch({ effects, scrollIntoView: false })
      }

      if (!snapshot && pendingJump?.id !== spec.id) {
        const top = spec.viewState?.scrollTop ?? scrolls.get(spec.id) ?? 0
        applyScrollTop(view, top)
        scrolls.set(spec.id, top)
      }

      // React may open the target tab after the link handler returns. Apply
      // its jump only after switching documents and restoring that tab's view.
      if (pendingJump?.id === spec.id) this.scrollToDocument(spec.id, pendingJump.pos, pendingJump.scrollTop)
      pendingJump = null
      if (restoreFocus && usePanes.getState().index===pane) view.focus()
    },
    insert(text) {
      if (view.state.readOnly || useWorkspace.getState().readOnlyMode) return
      if (view.composing) return
      const selection = view.state.selection.main
      view.dispatch({
        userEvent: "input.insert",
        changes: { from: selection.from, to: selection.to, insert: text },
        selection: { anchor: selection.from + text.length },
      })
      view.focus()
    },
    scrollTo(pos) {
      view.scrollDOM.dispatchEvent(new Event("vialo-navigate"))
      const clamped = Math.max(0, Math.min(pos, view.state.doc.length))
      view.dispatch({
        selection: { anchor: clamped },
        effects: EditorView.scrollIntoView(clamped, { y: "center" }),
      })
      view.focus()
    },
    scrollToDocument(id, pos, scrollTop) {
      if (currentId !== id) {
        pendingJump = { id, pos, scrollTop }
      } else if (scrollTop !== undefined) {
        view.dispatch({ selection: { anchor: Math.min(pos, view.state.doc.length) } })
        applyScrollTop(view, scrollTop)
        view.focus()
      } else {
        if (!pendingJump) recordJump(id)
        this.scrollTo(pos)
      }
    },
    getViewState() {
      return {
        cursor: view.state.selection.main.head,
        scrollTop: view.scrollDOM.scrollTop,
      }
    },
    undo() {
      if (!view.state.readOnly) undo(view)
    },
    redo() {
      if (!view.state.readOnly) redo(view)
    },
    cut() {
      void cutSelection(view)
    },
    copy() {
      void copySelection(view)
    },
    paste() {
      void pasteClipboard(view, !plain && smartPaste)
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
      if (!plain) void copyAsHtml(view)
    },
    copyAsPlain() {
      if (plain) void copyAsMarkdown(view)
      else void copyAsPlain(view)
    },
    pasteAsPlain() {
      void pasteAsPlain(view)
    },
    pickImage() {
      if (plain) return
      if (view.state.readOnly) return
      const target = view.state.doc
      pickImageFile((file) => {
        if (editorBridge.current?.view===view && !view.state.readOnly && target === view.state.doc) editorBridge.onImage(file)
      })
    },
    insertTable() {
      if (plain) return
      insertTable(view)
    },
    insertCodeBlock(language = "") {
      if (plain) return
      insertCodeBlock(view, language)
    },
    insertMathBlock() {
      if (plain) return
      insertMathBlock(view)
    },
    clearHeading() {
      if (plain) return
      clearHeading(view)
    },
    clearInlineMarks() {
      if (plain) return
      clearInlineMarks(view)
    },
    bold() {
      if (plain) return
      toggleBold(view)
    },
    italic() {
      if (plain) return
      toggleItalic(view)
    },
    strike() {
      if (plain) return
      toggleStrike(view)
    },
    code() {
      if (plain) return
      toggleInlineCode(view)
    },
    link() {
      if (plain) return
      insertLink(view)
    },
    heading(level) {
      if (plain) return
      setHeading(view, level)
    },
    quote() {
      if (plain) return
      toggleQuote(view)
    },
    bullet() {
      if (plain) return
      toggleBullet(view)
    },
    ordered() {
      if (plain) return
      toggleOrdered(view)
    },
    task() {
      if (plain) return
      toggleTask(view)
    },
    alert(kind) {
      if (plain) return
      insertAlert(view, kind)
    },
    rule() {
      if (plain) return
      insertHorizontalRule(view)
    },
    setTypewriter(on) {
      typewriter = on
      const effects = modeEffects(sourceMode, noteDir, typewriter, preview, autoPair, smartPaste, readOnly, plain)
      view.dispatch({ effects: [...effects, EditorView.scrollIntoView(view.state.selection.main.head, { y: "center" })] })
    },
    setSpellcheck(on) {
      view.dispatch({ effects: spellcheckCompartment.reconfigure(spellcheckExtension(on)) })
    },
    setPreviewOptions(options) {
      preview = options
      view.dispatch({ effects: modeEffects(sourceMode, noteDir, typewriter, preview, autoPair, smartPaste, readOnly, plain) })
    },
    setBehavior(nextAutoPair, nextSmartPaste) {
      autoPair = nextAutoPair
      smartPaste = nextSmartPaste
      view.dispatch({ effects: modeEffects(sourceMode, noteDir, typewriter, preview, autoPair, smartPaste, readOnly, plain) })
    },
    forget(id) {
      if (currentId === id && id === GUIDE_ID) guidePosition(id, view)
      states.delete(id)
      generations.delete(id)
      scrolls.delete(id)
      snapshots.delete(id)
    },
    destroy() {
      copies.delete(copy)
      view.destroy()
    },
  }
}

export function EditorPane({
  pane=0, locked,
  id,
  sourceMode,
  noteDir,
  generation,
}: {
  pane?:number; locked?:boolean
  id: string
  sourceMode: boolean
  noteDir: string
  generation: number
}) {
  const host = useRef<HTMLDivElement>(null)
  const handle = useRef<EditorHandle | null>(null)
  const typewriter = useWorkspace((state) => state.typewriterMode)
  const selected = usePanes(s=>s.index===pane)
  const globalLock=useWorkspace(activeReadOnly)
  const slot=usePanes(s=>s.groups[pane]?.slots.find(v=>v.id===id))
  const position=slot?.position
  const documentPath = useWorkspace(state => {
    const tab = state.tabs.find(item => item.id === id)
    return tab?.path ?? tab?.recoveredFrom
  })
  const plain = isPlain(documentPath)
  const readOnly = locked===undefined ? globalLock : locked || id===GUIDE_ID || isViewer(documentPath)
  const inlineMath = useWorkspace((state) => state.inlineMath)
  const blockMath = useWorkspace((state) => state.blockMath)
  const mermaidDiagrams = useWorkspace((state) => state.mermaidDiagrams)
  const autoPair = useWorkspace((state) => state.autoPair)
  const smartPaste = useWorkspace((state) => state.smartPaste)
  const workspaceQuery = useWorkspace(state =>
    state.sidebarMode === "search" && !sidebarHidden(state) && !state.findOpen ? state.searchQuery.trim() : "",
  )
  const restoredKey = useRef<string | null>(null)

  useLayoutEffect(() => {
    if (!host.current) return
    const next = createHandle(host.current,pane)
    handle.current = next
    handles.set(pane,next)
    if(usePanes.getState().index===pane) editorBridge.current = next
    return () => {
      handles.delete(pane)
      next.destroy()
      if (editorBridge.current === next) editorBridge.current = null
    }
  }, [])

  useLayoutEffect(() => {
    if(selected) editorBridge.current=handle.current
    const doc = documents.get(id)
    if (!doc) return
    const path = useWorkspace.getState().tabs.find((tab) => tab.id === id)?.path ?? null
    const key = `${id}:${generation}:${slot?.token}`
    const replaced=restoredKey.current?.startsWith(`${id}:${generation}:`) && restoredKey.current!==key
    if(replaced)handle.current?.forget(id)
    const shouldRestore = restoredKey.current !== key
    const viewState = id === GUIDE_ID ? guidePosition(id) : shouldRestore ? position ?? useWorkspace.getState().tabViews[path ?? id] ?? null : null
    handle.current?.open({
      plain,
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
    slot?.token, selected, plain,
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

  useLayoutEffect(() => {
    handle.current?.view?.dispatch({ effects: setWorkspaceQuery.of(workspaceQuery) })
  }, [id, generation, workspaceQuery])

  return <div className={`editor-host${readOnly ? " is-readonly" : ""}${isViewer(documentPath) ? " is-viewer" : ""}`} ref={host} />
}
