import {
  api,
  errorMessage,
  type ContentWidth,
  type LineEndingChoice,
  type LocaleChoice,
  type ThemeChoice,
} from "./api"
import { applyCustomTheme, applyDocumentLang, applyTheme, applyTypography } from "./appearance"
import { editorBridge } from "./editor/bridge"
import { explainError } from "./i18n"
import { persistPreference } from "./session"
import { useWorkspace, type FileSort } from "./store"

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
  if (state.sidebarCollapsed) state.setSidebarCollapsed(false)
  persistPreference()
}

export function updateFileSort(mutator: (prev: FileSort) => FileSort) {
  useWorkspace.getState().setFileSort(mutator)
  persistPreference()
}

export function toggleSidebar() {
  useWorkspace.getState().setSidebarCollapsed(!useWorkspace.getState().sidebarCollapsed)
  persistPreference()
}

export function toggleToolbar() {
  useWorkspace.getState().setToolbarVisible(!useWorkspace.getState().toolbarVisible)
  persistPreference()
}

export function toggleAiPanel() {
  useWorkspace.getState().toggleAiPanel()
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

export function toggleSource() {
  const state = useWorkspace.getState()
  const tab = state.tabs.find((item) => item.id === state.activeId)
  if (!tab) return
  if (state.splitPreview) {
    state.setSplitPreview(false)
    persistPreference()
  }
  state.setTabs(state.tabs.map((item) => (item.id === tab.id ? { ...item, sourceMode: !item.sourceMode } : item)))
}

export function toggleSplitPreview() {
  const next = !useWorkspace.getState().splitPreview
  useWorkspace.getState().setSplitPreview(next)
  if (next) {
    const state = useWorkspace.getState()
    const tab = state.tabs.find((item) => item.id === state.activeId)
    if (tab && !tab.sourceMode) {
      state.setTabs(state.tabs.map((item) => (item.id === tab.id ? { ...item, sourceMode: true } : item)))
    }
  }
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
  useWorkspace.getState().setFontSize(size)
  applyTypography(size, useWorkspace.getState().contentWidth)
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
  await applyCustomTheme(on)
  persistPreference()
}

export async function openThemesFolder() {
  try {
    await api.openThemesFolder()
    if (useWorkspace.getState().customTheme) await applyCustomTheme(true)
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
  if (useWorkspace.getState().sidebarCollapsed) useWorkspace.getState().setSidebarCollapsed(false)
  setSidebarMode("search")
}

// Re-export for callers that only need the persist knobs.
export { flushPreferences, persistPreference } from "./session"
