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
  exportActive(): Promise<void>
}

export function handleWorkspaceKey(event: KeyboardEvent, commands: Commands) {
  const { saveActiveAs, saveActive, newUntitled, openFolder, openFile, closeTab, cycleTab, exportActive } = commands
  if (event.isComposing || event.keyCode === 229) return
  const state = useWorkspace.getState()
  // This is a window capture listener, so modal controls cannot stop it
  // themselves. Let the active modal own both Escape and its input shortcuts.
  if (typeof document !== "undefined" && document.querySelector("dialog[open]")) return
  if (state.dialog || state.aboutOpen || state.shortcutsOpen || state.settingsOpen || state.paletteOpen) return
  if (event.key === "F1" && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
    event.preventDefault()
    if (!event.repeat) commands.openGuide()
    return
  }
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
  if (!mod) return
  const key = event.key.toLowerCase()
  if (isImage(state.tabs.find(tab => tab.id === state.activeId)?.path) && !event.altKey &&
    !(event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement)) {
    if (["0", "+", "=", "-", "c"].includes(key)) return
    if (key === "f" && !event.shiftKey) { event.preventDefault(); return }
  }
  if (event.altKey && !event.getModifierState?.("AltGraph") && ["+", "=", "-", "0"].includes(key)) {
    event.preventDefault()
    event.stopPropagation()
    void changeZoom(key === "0" ? 0 : key === "-" ? -1 : 1)
    return
  }
  const typing = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement
  if (key === "g" && !event.shiftKey && !event.altKey && !typing && editorBridge.current?.view) {
    event.preventDefault()
    if (!event.repeat) void jumpLine()
    return
  }
  if (key === "l" && event.shiftKey && !event.altKey && !typing) {
    event.preventDefault()
    state.setPaletteOpen(true, "spaces")
    return
  }
  if (key === "j" && !event.shiftKey && !event.altKey && !typing && editorBridge.current?.view?.hasFocus) {
    event.preventDefault()
    if (!event.repeat && !activeReadOnly(state)) window.dispatchEvent(new Event("vialo-inline-ai"))
    return
  }
  if (key === "," || event.key === ",") {
    event.preventDefault()
    useWorkspace.getState().setSettingsOpen(true)
    return
  }
  if (key === "p" && event.shiftKey) {
    event.preventDefault()
    useWorkspace.getState().setPaletteOpen(true, "commands")
    return
  }
  if (key === "p") {
    event.preventDefault()
    useWorkspace.getState().setPaletteOpen(true, "files")
    return
  }
  if (key === "s" && event.shiftKey) {
    event.preventDefault()
    void saveActiveAs()
    return
  }
  if (key === "s") {
    event.preventDefault()
    void saveActive()
    return
  }
  if (key === "n" && !event.shiftKey) {
    event.preventDefault()
    newUntitled()
    return
  }
  if (key === "o" && event.shiftKey) {
    event.preventDefault()
    void openFolder()
    return
  }
  if (key === "o") {
    event.preventDefault()
    void openFile()
    return
  }
  if (key === "f" && event.shiftKey) {
    event.preventDefault()
    openGlobalSearch()
    return
  }
  if (event.metaKey && event.altKey && (key === "f" || event.code === "KeyF")) {
    event.preventDefault()
    if (!isImage(state.tabs.find(tab => tab.id === state.activeId)?.path)) state.setFind(true, true)
    return
  }
  if (key === "f") {
    event.preventDefault()
    useWorkspace.getState().setFind(true, false)
    return
  }
  if (key === "h" && !event.metaKey) {
    event.preventDefault()
    useWorkspace.getState().setFind(true, true)
    return
  }
  // On US/Chinese Windows layouts Shift+Backslash reports "|" as the key.
  if (event.shiftKey && (event.key === "\\" || event.key === "|" || event.code === "Backslash")) {
    event.preventDefault()
    toggleSplitPreview()
    return
  }
  if (event.key === "\\") {
    event.preventDefault()
    toggleSource()
    return
  }
  if (key === "b" && event.shiftKey) {
    event.preventDefault()
    toggleSidebar()
    return
  }
  if (key === "a" && event.shiftKey) {
    event.preventDefault()
    toggleAiPanel()
    return
  }
  if (event.shiftKey && /^Digit[123]$/.test(event.code)) {
    event.preventDefault()
    const modes = ["files", "outline", "search"] as const
    setSidebarMode(modes[Number(event.code.slice(-1)) - 1])
    return
  }
  if (key === "t" && event.shiftKey && !event.altKey) {
    event.preventDefault()
    if (!event.repeat) void commands.reopenClosed()
    return
  }
  if (key === "t" && event.altKey && !event.shiftKey) {
    event.preventDefault()
    toggleToolbar()
    return
  }
  if (key === "j" && event.shiftKey) {
    event.preventDefault()
    toggleFocusMode()
    return
  }
  if (key === "y" && event.shiftKey) {
    event.preventDefault()
    toggleTypewriterMode()
    return
  }
  if (key === "r" && event.shiftKey) {
    event.preventDefault()
    toggleReadOnlyMode()
    return
  }
  if (event.key === "=" || event.key === "+" || event.key === "-") {
    event.preventDefault()
    const current = useWorkspace.getState().fontSize
    const next = stepFontSize(current, event.key === "-" ? -1 : 1)
    void setFontSize(next)
    return
  }
  if (event.code === "Digit0" && event.shiftKey) {
    event.preventDefault()
    void setFontSize(17)
    return
  }
  if (key === "w") {
    event.preventDefault()
    const id = useWorkspace.getState().activeId
    if (id) void closeTab(id)
    return
  }
  if (key === "tab") {
    event.preventDefault()
    cycleTab(event.shiftKey ? -1 : 1)
    return
  }
  if (key === "e" && event.shiftKey) {
    event.preventDefault()
    void exportActive()
    return
  }
  if (typing) return
  if (key === "c" && event.shiftKey) {
    event.preventDefault()
    editorBridge.current?.copyAsMarkdown()
    return
  }
  if (activeReadOnly(useWorkspace.getState())) return
  if (key === "v" && event.shiftKey) {
    if (event.target instanceof HTMLElement && event.target.closest(".vp-table-wrap .is-editing")) return
    event.preventDefault()
    editorBridge.current?.pasteAsPlain()
    return
  }
  if (key === "i" && event.shiftKey) {
    event.preventDefault()
    editorBridge.current?.pickImage()
    return
  }
  if (key === "t" && !event.shiftKey) {
    event.preventDefault()
    editorBridge.current?.insertTable()
    return
  }
  if (key === "k" && event.shiftKey) {
    event.preventDefault()
    editorBridge.current?.insertCodeBlock()
    return
  }
  if (key === "m" && event.shiftKey) {
    event.preventDefault()
    editorBridge.current?.insertMathBlock()
    return
  }
  if (event.shiftKey && /^Digit[789]$/.test(event.code)) {
    event.preventDefault()
    const action = event.code === "Digit7" ? "ordered" : event.code === "Digit8" ? "bullet" : "task"
    editorBridge.current?.[action]()
    return
  }
  if (key === "x" && event.shiftKey) {
    event.preventDefault()
    editorBridge.current?.strike()
    return
  }
  if (key === "b") {
    event.preventDefault()
    editorBridge.current?.bold()
    return
  }
  if (key === "i") {
    event.preventDefault()
    editorBridge.current?.italic()
    return
  }
  if (key === "k") {
    event.preventDefault()
    editorBridge.current?.link()
    return
  }
  if (key >= "1" && key <= "6" && !event.shiftKey) {
    event.preventDefault()
    editorBridge.current?.heading(Number(key))
    return
  }
  if (key === "0" && !event.shiftKey) {
    event.preventDefault()
    editorBridge.current?.clearHeading()
  }
}
