import { usePanes } from "./panes"
import { flushPortablePreferences } from "../../shared/portable"
import { isViewer } from "../../shared/textFiles"
import { api, type SessionPatch } from "../../shared/api"
import { useWorkspace } from "./store"

const DEBOUNCE_MS = 450

type PatchBuilder = () => SessionPatch

let buildPatch: PatchBuilder | null = null
let timer = 0
let chain: Promise<void> = Promise.resolve()
let revision = 0
let generation = 0

/** Wire how the current UI state becomes a SessionPatch. Call once at startup. */
export function configureSessionPersist(builder: PatchBuilder) {
  buildPatch = builder
}

/** Snapshot preferences + open tabs for the Rust settings file. */
export function buildSessionPatch(
  state: ReturnType<typeof useWorkspace.getState>,
  tabViews: SessionPatch["tabViews"],
): SessionPatch {
  const openTabs = state.tabs.flatMap((tab) => (tab.path && !isViewer(tab.path) ? [tab.path] : []))
  const activeTab = state.tabs.find((tab) => tab.id === state.activeId)?.path ?? null
  return {
    theme: state.theme,
    palettes: state.palettes,
    locale: state.locale,
    sidebarCollapsed: state.sidebarCollapsed,
    sidebarWidth: state.sidebarWidth,
    toolbarVisible: state.toolbarVisible,
    focusMode: state.focusMode,
    typewriterMode: state.typewriterMode,
    readOnlyMode: usePanes.getState().groups.length===1 && state.readOnlyMode,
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
    showImages: state.showImages,
    imageDotSlash: state.imageDotSlash,
    newEncoding: state.newEncoding, fallbackEncoding: state.fallbackEncoding,
    defaultLineEnding: state.defaultLineEnding,
    openExportFolder: state.openExportFolder,
    exportBareHtml: state.exportBareHtml,
    autoPair: state.autoPair,
    smartPaste: state.smartPaste,
    showBackToTop: state.showBackToTop,
    splitPreview: usePanes.getState().groups.length===1 && state.splitPreview,
    customTheme: state.customTheme,
    autoCheckUpdates: state.autoCheckUpdates,
    sidebarMode: state.sidebarMode,
    filesView: state.filesView,
    foldersFirst: state.fileSort.foldersFirst,
    fileSortKey: state.fileSort.key,
    fileSortReverse: state.fileSort.reverse,
    tabViews: Object.fromEntries(Object.entries(tabViews ?? {}).filter(([path]) => !isViewer(path))),
    aiPanelOpen: state.aiPanelOpen,
    aiPanelWidth: state.aiPanelWidth,
    lastRoot: state.root,
    openTabs,
    activeTab: isViewer(activeTab) ? null : activeTab,
  }
}

// A previous write must never acknowledge a newer preference change.
function runWrite() {
  const owner = generation
  chain = chain.catch(() => undefined).then(async () => {
    if (!buildPatch || owner !== generation) return
    const writing = revision
    try {
      await api.saveSession(buildPatch())
    } catch (error) {
      if (owner === generation && writing === revision) schedule(4000)
      throw error
    }
  })
  return chain
}

function schedule(delay: number) {
  window.clearTimeout(timer)
  timer = window.setTimeout(() => {
    timer = 0
    // Retry in the background. Explicit flushes report errors to the caller.
    void runWrite().catch(() => undefined)
  }, delay)
}

export function persistPreference() {
  revision++
  schedule(DEBOUNCE_MS)
}

export async function flushPersistSession() {
  let writing: number
  do {
    window.clearTimeout(timer)
    timer = 0
    writing = revision
    await runWrite()
    await flushPortablePreferences()
  } while (writing !== revision)
}

export function stopSessionPersist() {
  generation++
  window.clearTimeout(timer)
  timer = 0
  buildPatch = null
}
