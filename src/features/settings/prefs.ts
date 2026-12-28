import { isPlain, isViewer } from "../../shared/textFiles"
import { palettes as paletteIds, type PaletteId } from "../../themes"
import { GUIDE_ID } from "../../app/guide"
import {
  api,
  errorMessage,
  type ContentWidth,
  type LineEndingChoice,
  type LocaleChoice,
  type ThemeChoice,
} from "../../shared/api"
import {
  applyCustomTheme,
  applyDocumentLang,
  applyTheme,
  applyTypography,
  clampFontSize,
  normalizeDelay,
  normalizeEditorFont,
  normalizeLineHeight,
  normalizeMonoFont,
} from "./appearance"
import { editorBridge } from "../editor/bridge"
import { explainError } from "../../shared/i18n"
import { persistPreference } from "../workspace/session"
import { sidebarHidden, useWorkspace, visibleSidebarState, type FileSort } from "../workspace/store"

function currentPath() {
  const state = useWorkspace.getState()
  const tab = state.tabs.find(item => item.id === state.activeId)
  return tab?.path ?? tab?.recoveredFrom
}

function toast(message: string) {
  useWorkspace.getState().setToast(message)
  window.setTimeout(() => {
    if (useWorkspace.getState().toast === message) useWorkspace.getState().setToast(null)
  }, 3200)
}

function explain(error: unknown) {
  return explainError(errorMessage(error))
}

export function toggleFilesView() {
  const current = useWorkspace.getState().filesView
  useWorkspace.getState().setFilesView(current === "tree" ? "list" : "tree")
  persistPreference()
}

export function setSidebarMode(mode: "files" | "outline" | "search") {
  const state = useWorkspace.getState()
  state.setSidebarMode(mode)
  if (sidebarHidden(state)) showSidebar()
  persistPreference()
}

export function updateFileSort(mutator: (prev: FileSort) => FileSort) {
  useWorkspace.getState().setFileSort(mutator)
  persistPreference()
}

function showSidebar() {
  useWorkspace.setState(visibleSidebarState)
}

export function toggleSidebar() {
  const state = useWorkspace.getState()
  if (sidebarHidden(state)) showSidebar()
  else state.setSidebarCollapsed(true)
  persistPreference()
}

export function toggleToolbar() {
  useWorkspace.getState().setToolbarVisible(!useWorkspace.getState().toolbarVisible)
  persistPreference()
}

export function toggleAiPanel() {
  const restore = document.activeElement?.closest("#ai-panel")
  useWorkspace.getState().toggleAiPanel()
  if (restore) editorBridge.current?.view?.focus()
  persistPreference()
}

export function setAiPanelOpen(open: boolean) {
  useWorkspace.getState().setAiPanelOpen(open)
  persistPreference()
}

export function setAiPanelWidth(width: number) {
  useWorkspace.getState().setAiPanelWidth(width)
  persistPreference()
}

export function toggleFocusMode() {
  useWorkspace.getState().setFocusMode(!useWorkspace.getState().focusMode)
  persistPreference()
}

export function toggleTypewriterMode() {
  const next = !useWorkspace.getState().typewriterMode
  useWorkspace.getState().setTypewriterMode(next)
  editorBridge.current?.setTypewriter(next)
  persistPreference()
}

/** Remember the visible line before React resizes the editor and CodeMirror reflows it. */
function preserveReadingPosition() {
  const view = editorBridge.current?.view
  if (!view || !view.scrollDOM.scrollTop) return
  const doc = view.state.doc
  const top = view.scrollDOM.scrollTop - view.documentPadding.top
  const block = view.lineBlockAtHeight(Math.max(0, top))
  const fraction = (top - block.top) / Math.max(1, block.height)
  const selection = view.state.selection
  const restore = () => {
    if (editorBridge.current?.view !== view || view.state.doc !== doc || !view.state.selection.eq(selection)) return
    const line = view.lineBlockAt(block.from)
    const target = view.documentPadding.top + line.top + line.height * fraction
    if (Math.abs(view.scrollDOM.scrollTop - target) > 1) view.scrollDOM.scrollTop = target
  }
  requestAnimationFrame(() => {
    restore()
    requestAnimationFrame(restore)
  })
}

export function toggleSource() {
  if (isPlain(currentPath())) return
  const state = useWorkspace.getState()
  const tab = state.tabs.find((item) => item.id === state.activeId)
  if (!tab) return
  preserveReadingPosition()
  // The source command explicitly selects source when leaving split.
  if (state.splitPreview) {
    state.setTabs(state.tabs.map((item) => item.id === tab.id ? { ...item, sourceMode: true } : item))
    state.setSplitPreview(false)
    persistPreference()
    return
  }
  state.setTabs(state.tabs.map((item) => (item.id === tab.id ? { ...item, sourceMode: !item.sourceMode } : item)))
}

export function toggleSplitPreview() {
  if (isPlain(currentPath())) return
  preserveReadingPosition()
  // Split forces the left pane into source via App (`sourceMode || splitPreview`).
  // Do not write that into the tab — exiting split must restore the prior mode.
  useWorkspace.getState().setSplitPreview(!useWorkspace.getState().splitPreview)
  persistPreference()
}

export function toggleReadOnlyMode() {
  if (isViewer(currentPath())) return
  if (useWorkspace.getState().activeId === GUIDE_ID) return
  preserveReadingPosition()
  const next = !useWorkspace.getState().readOnlyMode
  useWorkspace.getState().setReadOnlyMode(next)
  persistPreference()
}

export function selectPalette(id: PaletteId, activate = false) {
  const mode = paletteIds.light.some(value => value === id) ? "light" : "dark"
  const { palettes, theme } = useWorkspace.getState()
  const next = activate || theme !== "system" ? mode : theme
  useWorkspace.setState({ palettes: { ...palettes, [mode]: id }, theme: next })
  applyTheme(next)
  persistPreference()
}

export async function setTheme(theme: ThemeChoice) {
  useWorkspace.getState().setTheme(theme)
  applyTheme(theme)
  persistPreference()
}

export async function setLocale(locale: LocaleChoice) {
  useWorkspace.getState().setLocale(locale)
  applyDocumentLang()
  persistPreference()
}

export async function setFontSize(size: number) {
  const next = clampFontSize(size)
  useWorkspace.getState().setFontSize(next)
  applyTypography(next, useWorkspace.getState().contentWidth)
  persistPreference()
}

export async function setEditorFont(font: string) {
  useWorkspace.getState().setEditorFont(normalizeEditorFont(font))
  applyTypography()
  persistPreference()
}

export async function setMonoFont(font: string) {
  useWorkspace.getState().setMonoFont(normalizeMonoFont(font))
  applyTypography()
  persistPreference()
}

export async function setLineHeight(lineHeight: number) {
  useWorkspace.getState().setLineHeight(normalizeLineHeight(lineHeight))
  applyTypography()
  persistPreference()
}

export async function setAutoSaveDelay(ms: number) {
  useWorkspace.getState().setAutoSaveDelayMs(normalizeDelay(ms))
  persistPreference()
}

export async function setSpellcheck(on: boolean) {
  useWorkspace.getState().setSpellcheck(on)
  editorBridge.current?.setSpellcheck?.(on)
  persistPreference()
}

export async function setContentWidth(width: ContentWidth) {
  useWorkspace.getState().setContentWidth(width)
  applyTypography(useWorkspace.getState().fontSize, width)
  persistPreference()
}

export async function setInlineMath(on: boolean) {
  useWorkspace.getState().setInlineMath(on)
  persistPreference()
}

export async function setBlockMath(on: boolean) {
  useWorkspace.getState().setBlockMath(on)
  persistPreference()
}

export async function setMermaidDiagrams(on: boolean) {
  useWorkspace.getState().setMermaidDiagrams(on)
  persistPreference()
}

export async function setPreferRelativeImages(on: boolean) {
  useWorkspace.getState().setPreferRelativeImages(on)
  persistPreference()
}

export async function setImageDotSlash(on: boolean) {
  useWorkspace.getState().setImageDotSlash(on)
  persistPreference()
}

export async function setDefaultLineEnding(ending: LineEndingChoice) {
  useWorkspace.getState().setDefaultLineEnding(ending)
  persistPreference()
}

export async function setOpenExportFolder(on: boolean) {
  useWorkspace.getState().setOpenExportFolder(on)
  persistPreference()
}

export async function setExportBareHtml(on: boolean) {
  useWorkspace.getState().setExportBareHtml(on)
  persistPreference()
}

export async function setAutoPair(on: boolean) {
  useWorkspace.getState().setAutoPair(on)
  editorBridge.current?.setBehavior(on, useWorkspace.getState().smartPaste)
  persistPreference()
}

export async function setSmartPaste(on: boolean) {
  useWorkspace.getState().setSmartPaste(on)
  editorBridge.current?.setBehavior(useWorkspace.getState().autoPair, on)
  persistPreference()
}

export async function setCustomTheme(on: boolean) {
  useWorkspace.getState().setCustomTheme(on)
  persistPreference()
  return applyCustomTheme(on)
}

export async function setAutoCheckUpdates(on: boolean) {
  useWorkspace.getState().setAutoCheckUpdates(on)
  persistPreference()
}

export async function openThemesFolder() {
  try {
    await api.openThemesFolder()
  } catch (error) {
    toast(explain(error))
  }
}

export async function clearRecentRoots() {
  useWorkspace.getState().setRecent([])
  try {
    await api.clearRecentRoots()
  } catch {
    /* Local list is cleared even if disk write fails. */
  }
}

export function openPalette(mode: "files" | "commands" = "files") {
  useWorkspace.getState().setPaletteOpen(true, mode)
}

export function openGlobalSearch() {
  const input = document.querySelector<HTMLInputElement>(".search-panel .search-input")
  if (input) {
    input.focus()
    input.select()
    return
  }
  setSidebarMode("search")
}

// Re-export for callers that only need the persist knobs.
export { persistPreference } from "../workspace/session"
