import {usePanes,focusGroup,layoutTo} from "./panes"
import { commandFor, useBindings } from "../../app/keybindings"
import { toggleCurrentSection } from "../editor/bodyTools"
import { openExportMenu } from "../export/formats"
import { runWindowAction } from "../../app/windowActions"
import { isImage } from "../../shared/textFiles"
import { navigate } from "./navigation"
import { changeZoom } from "../../app/zoom"
import { stepFontSize } from "../settings/appearance"
import { editorBridge } from "../editor/bridge"
import { t } from "../../shared/i18n"
import { activeReadOnly, askDialog, useWorkspace } from "./store"
import {
  openGlobalSearch, setFontSize, setSidebarMode, toggleAiPanel, toggleFocusMode,
  toggleReadOnlyMode, toggleSidebar, toggleSource, toggleSplitPreview, toggleToolbar, toggleTypewriterMode,
} from "../settings/prefs"

export async function jumpLine() {
  const view = editorBridge.current?.view
  if (!view || view.composing) return
  const { doc, selection } = view.state
  const id = useWorkspace.getState().activeId
  let value = String(doc.lineAt(selection.main.head).number)
  for (;;) {
    const answer = await askDialog({
      title: t("jumpLine") + " (1–" + view.state.doc.lines + ")", value,
      actions: [{ id: "cancel", label: t("cancel"), tone: "ghost" }, { id: "ok", label: t("confirm"), tone: "primary" }],
    })
    if (answer.action !== "ok" || view !== editorBridge.current?.view || id !== useWorkspace.getState().activeId) return
    value = answer.value.trim()
    if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > view.state.doc.lines) continue
    view.dispatch({ selection: { anchor: view.state.doc.line(Number(value)).from }, scrollIntoView: true })
    view.focus()
    return
  }
}

type Commands = {
  openGuide(): void
  saveActiveAs(): Promise<boolean>
  saveActive(): Promise<void>
  newUntitled(): void
  openFolder(): Promise<void>
  openFile(): Promise<void>
  reopenClosed(): Promise<void>
  closeTab(id: string): Promise<boolean>
  cycleTab(direction: number): void
}

export function handleWorkspaceKey(event: KeyboardEvent, commands: Commands) {
  const { saveActiveAs, saveActive, newUntitled, openFolder, openFile, closeTab, cycleTab } = commands
  if (event.isComposing || event.keyCode === 229) return
  const state = useWorkspace.getState()
  // This is a window capture listener, so modal controls cannot stop it
  // themselves. Let the active modal own both Escape and its input shortcuts.
  if (typeof document !== "undefined" && document.querySelector("dialog[open]")) return
  if (state.dialog || state.aboutOpen || state.shortcutsOpen || state.settingsOpen || state.paletteOpen) return
  if (event.key === "Escape") {
    if (document.querySelector(".menu-backdrop, .menubar-item.is-open, .toolbar-menu.is-open, .folder-panel, .line-heading-menu")) return
    if (state.findOpen) {
      state.setFind(false)
      if (event.target instanceof Element && event.target.closest(".findbar")) {
        event.preventDefault()
        editorBridge.current?.view?.focus()
      }
    }
    return
  }
  const mod = event.ctrlKey || event.metaKey
  if (!mod && event.altKey && !event.shiftKey && ["ArrowLeft", "ArrowRight"].includes(event.key)
    && !(event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement)) {
    event.preventDefault()
    navigate(event.key === "ArrowLeft")
    return
  }
  if (!mod && !event.altKey && !event.key.startsWith("F")) return
  const key = event.key.toLowerCase()
  if (mod && isImage(state.tabs.find(tab => tab.id === state.activeId)?.path) && !event.altKey &&
    !(event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement)) {
    if (["0", "+", "=", "-", "c"].includes(key)) return
    if (key === "f" && !event.shiftKey) { event.preventDefault(); return }
  }
  if (mod && event.altKey && !event.getModifierState?.("AltGraph") && ["+", "=", "-", "0"].includes(key)) {
    event.preventDefault()
    event.stopPropagation()
    void changeZoom(key === "0" ? 0 : key === "-" ? -1 : 1)
    return
  }
  const typing = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement
  if (mod && !event.altKey && ["=", "+", "-"].includes(key)) {
    event.preventDefault()
    void setFontSize(stepFontSize(state.fontSize, key === "-" ? -1 : 1))
    return
  }
  if (mod && key === "tab") {
    event.preventDefault()
    cycleTab(event.shiftKey ? -1 : 1)
    return
  }
  const command = commandFor(event)
  const { map } = useBindings.getState()
  if (!command || (typing && map[command] !== undefined)) return
  const editor = editorBridge.current
  const run = (fn: () => unknown) => {
    event.preventDefault()
    event.stopPropagation()
    if (!event.repeat) void fn()
  }
  switch (command) {
    case "paneSplit": return run(()=>{
      const n=usePanes.getState().groups.length
      if(n<4)layoutTo(n===1?"columns":n===2?"left":"grid")
    })
    case "paneEqual": return run(()=>usePanes.setState({x:50,y:50}))
    case "paneMerge": return run(()=>layoutTo("single"))
    case "paneLayout": return run(()=>window.dispatchEvent(new Event("vialo-layout")))
    case "paneNext": case "panePrev": case "paneMax": {
      const b=usePanes.getState(), n=b.groups.length
      if(n>1&&!state.splitPreview)run(()=>command==="paneMax"?usePanes.setState({max:!b.max}):focusGroup((b.index+(command==="paneNext"?1:n-1))%n,true))
      return
    }
    case "toggleFullscreen": case "openDevtools": return run(() => runWindowAction(command))
    case "markdownGuide": return run(commands.openGuide)
    case "preferences": return run(() => state.setSettingsOpen(true))
    case "commandPalette": return run(() => state.setPaletteOpen(true,"commands"))
    case "quickOpen": return run(() => state.setPaletteOpen(true,"files"))
    case "spacesTitle": if (!typing) run(() => state.setPaletteOpen(true,"spaces")); return
    case "newFile": return run(newUntitled)
    case "openFolder": return run(openFolder)
    case "openFile": return run(openFile)
    case "save": return run(saveActive)
    case "saveAs": return run(saveActiveAs)
    case "reopenClosed": return run(commands.reopenClosed)
    case "closeCurrentTab": return run(() => state.activeId && closeTab(state.activeId))
    case "settingsExport": return run(openExportMenu)
    case "globalSearch": return run(openGlobalSearch)
    case "find": case "replace": return run(() => {
      if (!isImage(state.tabs.find(tab => tab.id === state.activeId)?.path)) state.setFind(true,command === "replace")
    })
    case "jumpLine": if (!typing && editor?.view) run(jumpLine); return
    case "aiPanel": return run(toggleAiPanel)
    case "toolbar": return run(toggleToolbar)
    case "sidebar": return run(toggleSidebar)
    case "filesMode": return run(() => setSidebarMode("files"))
    case "outlineMode": return run(() => setSidebarMode("outline"))
    case "searchMode": return run(() => setSidebarMode("search"))
    case "toggleSource": return run(toggleSource)
    case "splitPreview": return run(toggleSplitPreview)
    case "focusMode": return run(toggleFocusMode)
    case "typewriterMode": return run(toggleTypewriterMode)
    case "readOnlyMode": return run(toggleReadOnlyMode)
    case "resetTextSize": return run(() => setFontSize(17))
  }
  if (typing || !editor || event.target instanceof HTMLElement && event.target.closest(".vp-table-wrap .is-editing")) return
  if (command === "copyAsMarkdown") return run(() => editor.copyAsMarkdown())
  if (activeReadOnly(state)) return
  switch (command) {
    case "foldSection": return run(() => editor.view && toggleCurrentSection(editor.view))
    case "aiInline": if (editor.view?.hasFocus) run(() => window.dispatchEvent(new Event("vialo-inline-ai"))); return
    case "pasteAsPlain": return run(() => editor.pasteAsPlain())
    case "insertImage": return run(() => editor.pickImage())
    case "insertTable": return run(() => editor.insertTable())
    case "insertCodeBlock": return run(() => editor.insertCodeBlock())
    case "insertMathBlock": return run(() => editor.insertMathBlock())
    case "orderedList": return run(() => editor.ordered())
    case "bulletList": return run(() => editor.bullet())
    case "taskList": return run(() => editor.task())
    case "strike": return run(() => editor.strike())
    case "bold": return run(() => editor.bold())
    case "italic": return run(() => editor.italic())
    case "insertLink": return run(() => editor.link())
    case "paragraph": return run(() => editor.clearHeading())
    default: if (/^heading[1-6]$/.test(command)) run(() => editor.heading(Number(command.slice(-1))))
  }
}
