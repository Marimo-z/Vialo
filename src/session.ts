import { api, type SessionPatch } from "./api"
import { useWorkspace } from "./store"

const DEBOUNCE_MS = 450

type PatchBuilder = () => SessionPatch

let buildPatch: PatchBuilder | null = null
let timer = 0
let chain: Promise<void> = Promise.resolve()
let dirty = false

/** Wire how the current UI state becomes a SessionPatch. Call once at startup. */
export function configureSessionPersist(builder: PatchBuilder) {
  buildPatch = builder
}

/** Snapshot preferences + open tabs for the Rust settings file. */
export function buildSessionPatch(
  state: ReturnType<typeof useWorkspace.getState>,
  tabViews: SessionPatch["tabViews"],
): SessionPatch {
  const openTabs = state.tabs.flatMap((tab) => (tab.path ? [tab.path] : []))
  const activeTab = state.tabs.find((tab) => tab.id === state.activeId)?.path ?? null
  return {
    theme: state.theme,
    locale: state.locale,
    sidebarCollapsed: state.sidebarCollapsed,
    sidebarWidth: state.sidebarWidth,
    toolbarVisible: state.toolbarVisible,
    focusMode: state.focusMode,
    typewriterMode: state.typewriterMode,
    readOnlyMode: state.readOnlyMode,
    autoSave: state.autoSave,
    autoSaveDelayMs: state.autoSaveDelayMs,
    fontSize: state.fontSize,
    editorFont: state.editorFont,
    monoFont: state.monoFont,
    lineHeight: state.lineHeight,
    spellcheck: state.spellcheck,
    contentWidth: state.contentWidth,
    inlineMath: state.inlineMath,
    blockMath: state.blockMath,
    mermaidDiagrams: state.mermaidDiagrams,
    preferRelativeImages: state.preferRelativeImages,
    imageDotSlash: state.imageDotSlash,
    defaultLineEnding: state.defaultLineEnding,
    openExportFolder: state.openExportFolder,
    exportBareHtml: state.exportBareHtml,
    autoPair: state.autoPair,
    smartPaste: state.smartPaste,
    showBackToTop: state.showBackToTop,
    splitPreview: state.splitPreview,
    customTheme: state.customTheme,
    autoCheckUpdates: state.autoCheckUpdates,
    sidebarMode: state.sidebarMode,
    filesView: state.filesView,
    foldersFirst: state.fileSort.foldersFirst,
    fileSortKey: state.fileSort.key,
    fileSortReverse: state.fileSort.reverse,
    tabViews,
    aiPanelOpen: state.aiPanelOpen,
    aiPanelWidth: state.aiPanelWidth,
    lastRoot: state.root,
    openTabs,
    activeTab,
  }
}

async function writeSession() {
  if (!buildPatch) return
  await api.saveSession(buildPatch())
  dirty = false
}

function runWrite() {
  chain = chain.catch(() => undefined).then(() => writeSession()).catch(() => undefined)
  return chain
}

/** Debounced persist; coalesces rapid preference toggles. */
export function queuePersistSession() {
  dirty = true
  window.clearTimeout(timer)
  timer = window.setTimeout(() => {
    void runWrite()
  }, DEBOUNCE_MS)
}

/** Flush immediately (app quit / critical paths). */
export async function flushPersistSession() {
  window.clearTimeout(timer)
  timer = 0
  await runWrite()
}

export function isSessionPersistDirty() {
  return dirty
}

export function clearSessionPersistTimer() {
  window.clearTimeout(timer)
  timer = 0
}

export function persistPreference() {
  queuePersistSession()
}

export async function flushPreferences() {
  try {
    await flushPersistSession()
  } catch {
    /* Local prefs still apply if disk write fails. */
  }
}
