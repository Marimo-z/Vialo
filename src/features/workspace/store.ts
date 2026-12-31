import { isViewer, type TextEncoding } from "../../shared/textFiles"
import { defaultPalettes, type ThemePalettes } from "../../themes"
import { GUIDE_ID } from "../../app/guide"
import { create } from "zustand"
import { panelSizes } from "../../shared/lib/panelLayout"
import type { SearchHit, ContentWidth, LineEndingChoice, LocaleChoice, ThemeChoice } from "../../shared/api"

export type TabInfo = {
  deferred?: boolean
  encoding?: TextEncoding
  id: string
  path: string | null
  /** Display only. A recovered copy never writes to the original implicitly. */
  recoveredFrom?: string | null
  lineEnding: "lf" | "crlf"
  sourceMode: boolean
}

export type TreeNode = {
  name: string
  path: string
  isDir: boolean
  children: TreeNode[] | null
}

export type FileSortKey = "name" | "title"
export type FileSort = {
  foldersFirst: boolean
  key: FileSortKey
  reverse: boolean
}

export type DialogAction = {
  id: string
  label: string
  tone?: "primary" | "danger" | "ghost" | "secondary"
}

export type DialogRequest = {
  title: string
  comparison?: { mine: string; disk: string }
  body?: string
  selectionEnd?: number
  value?: string
  placeholder?: string
  actions: DialogAction[]
  /** Existing action that safely dismisses this prompt. Defaults to "cancel". */
  dismissAction?: string
  resolve: (result: { action: string; value: string }) => void
}

// At high zoom only one side panel fits. Preserve the saved sidebar preference.
export function visibleSidebarState(state: Pick<WorkspaceState, "compactPanels" | "aiPanelOpen">) {
  return { sidebarCollapsed: false, aiPanelOpen: !state.compactPanels && state.aiPanelOpen }
}

export function sidebarHidden(state: Pick<WorkspaceState, "sidebarCollapsed" | "aiPanelOpen" | "compactPanels">) {
  return state.sidebarCollapsed || (state.compactPanels && state.aiPanelOpen)
}

export function activeReadOnly(state: Pick<WorkspaceState, "activeId" | "readOnlyMode" | "tabs">) {
  return state.activeId === GUIDE_ID || state.readOnlyMode || isViewer(state.tabs.find(tab => tab.id === state.activeId)?.path)
}

type WorkspaceState = {
  ready: boolean
  theme: ThemeChoice
  palettes: ThemePalettes
  locale: LocaleChoice
  localeEpoch: number
  spaces: import("../../shared/api").Space[]
  compactPanels: boolean
  sidebarCollapsed: boolean
  sidebarWidth: number
  sidebarMode: "files" | "outline" | "search"
  filesView: "tree" | "list"
  fileSort: FileSort
  toolbarVisible: boolean
  focusMode: boolean
  typewriterMode: boolean
  readOnlyMode: boolean
  autoSave: boolean
  autoSaveDelayMs: number
  fontSize: number
  editorFont: string
  monoFont: string
  lineHeight: number
  spellcheck: boolean
  contentWidth: ContentWidth
  inlineMath: boolean
  blockMath: boolean
  mermaidDiagrams: boolean
  preferRelativeImages: boolean
  showImages: boolean
  imageDotSlash: boolean
  newEncoding: TextEncoding
  fallbackEncoding: TextEncoding | "system"
  defaultLineEnding: LineEndingChoice
  openExportFolder: boolean
  exportBareHtml: boolean
  autoPair: boolean
  smartPaste: boolean
  showBackToTop: boolean
  splitPreview: boolean
  customTheme: boolean
  autoCheckUpdates: boolean
  tabViews: Record<string, { cursor: number; scrollTop: number }>
  settingsOpen: boolean
  settingsTarget?: "spellcheck"
  settingsSection: "keys" | "file" | "editor" | "image" | "markdown" | "export" | "appearance" | "general" | "ai"
  aiPanelOpen: boolean
  aiPanelWidth: number
  paletteOpen: boolean
  paletteMode: "files" | "commands" | "spaces"
  shortcutsOpen: boolean
  aboutOpen: boolean
  searchCache: { query: string; hits: SearchHit[] } | null
  searchOptions: { sensitive: boolean; regex: boolean; directory: string }
  searchQuery: string
  searchScroll: number
  root: string | null
  recentRoots: string[]
  tree: TreeNode | null
  expanded: Record<string, boolean>
  tabs: TabInfo[]
  activeId: string | null
  dirty: Record<string, boolean>
  docGen: Record<string, number>
  findRequest: number
  findOpen: boolean
  replaceOpen: boolean
  status: string
  toast: string | null
  dialog: DialogRequest | null
  setReady: (ready: boolean) => void
  setTheme: (theme: ThemeChoice) => void
  setLocale: (locale: LocaleChoice) => void
  bumpLocale: () => void
  setSidebarCollapsed: (collapsed: boolean) => void
  setSidebarWidth: (width: number) => void
  setSidebarMode: (mode: "files" | "outline" | "search") => void
  setFilesView: (view: "tree" | "list") => void
  setFileSort: (fileSort: FileSort | ((prev: FileSort) => FileSort)) => void
  setToolbarVisible: (visible: boolean) => void
  setFocusMode: (on: boolean) => void
  setTypewriterMode: (on: boolean) => void
  setReadOnlyMode: (on: boolean) => void
  setAutoSave: (on: boolean) => void
  setAutoSaveDelayMs: (ms: number) => void
  setFontSize: (size: number) => void
  setEditorFont: (font: string) => void
  setMonoFont: (font: string) => void
  setLineHeight: (lineHeight: number) => void
  setSpellcheck: (on: boolean) => void
  setContentWidth: (width: ContentWidth) => void
  setInlineMath: (on: boolean) => void
  setBlockMath: (on: boolean) => void
  setMermaidDiagrams: (on: boolean) => void
  setPreferRelativeImages: (on: boolean) => void
  setImageDotSlash: (on: boolean) => void
  setDefaultLineEnding: (ending: LineEndingChoice) => void
  setOpenExportFolder: (on: boolean) => void
  setExportBareHtml: (on: boolean) => void
  setAutoPair: (on: boolean) => void
  setSmartPaste: (on: boolean) => void
  setSplitPreview: (on: boolean) => void
  setCustomTheme: (on: boolean) => void
  setAutoCheckUpdates: (on: boolean) => void
  setTabViews: (views: Record<string, { cursor: number; scrollTop: number }>) => void
  setSettingsOpen: (open: boolean, section?: WorkspaceState["settingsSection"], target?: WorkspaceState["settingsTarget"]) => void
  setSettingsSection: (section: WorkspaceState["settingsSection"]) => void
  setAiPanelOpen: (open: boolean) => void
  toggleAiPanel: () => void
  setAiPanelWidth: (width: number) => void
  setPaletteOpen: (open: boolean, mode?: WorkspaceState["paletteMode"]) => void
  setShortcutsOpen: (open: boolean) => void
  setAboutOpen: (open: boolean) => void
  setRoot: (root: string | null) => void
  setRecent: (roots: string[]) => void
  setTree: (tree: TreeNode | null) => void
  setExpanded: (path: string, expanded: boolean) => void
  updateChildren: (path: string, children: TreeNode[]) => void
  setTabs: (tabs: TabInfo[]) => void
  setActive: (id: string | null) => void
  setDirty: (id: string, dirty: boolean) => void
  bumpDoc: (id: string) => void
  setFind: (open: boolean, replace?: boolean) => void
  setStatus: (status: string) => void
  setToast: (toast: string | null) => void
  setDialog: (dialog: DialogRequest | null) => void
}

function mapChildren(node: TreeNode, path: string, children: TreeNode[]): TreeNode {
  if (node.path === path) return { ...node, children }
  if (!node.children) return node
  return { ...node, children: node.children.map((child) => mapChildren(child, path, children)) }
}

export const useWorkspace = create<WorkspaceState>((set) => ({
  ready: false,
  theme: "system",
  palettes: defaultPalettes,
  locale: "system",
  localeEpoch: 0,
  spaces: [],
  compactPanels: false,
  sidebarCollapsed: false,
  sidebarWidth: panelSizes.sidebar.initial,
  sidebarMode: "files",
  filesView: "tree",
  fileSort: { foldersFirst: true, key: "name", reverse: false },
  toolbarVisible: true,
  focusMode: false,
  typewriterMode: false,
  readOnlyMode: false,
  autoSave: false,
  autoSaveDelayMs: 900,
  fontSize: 17,
  editorFont: "default",
  monoFont: "default",
  lineHeight: 1.65,
  spellcheck: false,
  contentWidth: "normal",
  inlineMath: true,
  blockMath: true,
  mermaidDiagrams: true,
  preferRelativeImages: true,
  showImages: true,
  imageDotSlash: false,
  newEncoding: "utf8", fallbackEncoding: "system",
  defaultLineEnding: "auto",
  openExportFolder: true,
  exportBareHtml: false,
  autoPair: true,
  smartPaste: true,
  showBackToTop: true,
  splitPreview: false,
  customTheme: true,
  autoCheckUpdates: true,
  tabViews: {},
  settingsOpen: false,
  settingsSection: "appearance",
  aiPanelOpen: true,
  aiPanelWidth: panelSizes.ai.initial,
  paletteOpen: false,
  paletteMode: "files",
  shortcutsOpen: false,
  aboutOpen: false,
  searchCache: null,
  searchOptions: { sensitive: false, regex: false, directory: "" },
  searchQuery: "",
  searchScroll: 0,
  root: null,
  recentRoots: [],
  tree: null,
  expanded: {},
  tabs: [],
  activeId: null,
  dirty: {},
  docGen: {},
  findRequest: 0,
  findOpen: false,
  replaceOpen: false,
  status: "",
  toast: null,
  dialog: null,
  setReady: (ready) => set({ ready }),
  setTheme: (theme) => set({ theme }),
  setLocale: (locale) => set((state) => ({ locale, localeEpoch: state.localeEpoch + 1 })),
  bumpLocale: () => set((state) => ({ localeEpoch: state.localeEpoch + 1 })),
  setSidebarCollapsed: (sidebarCollapsed) => set({ sidebarCollapsed }),
  setSidebarWidth: (width) => set({ sidebarWidth: Math.min(panelSizes.sidebar.max, Math.max(panelSizes.sidebar.min, Math.round(width))) }),
  setSidebarMode: (sidebarMode) => set({ sidebarMode }),
  setFilesView: (filesView) => set({ filesView }),
  setFileSort: (fileSort) =>
    set((state) => ({ fileSort: typeof fileSort === "function" ? fileSort(state.fileSort) : fileSort })),
  setToolbarVisible: (toolbarVisible) => set({ toolbarVisible }),
  setFocusMode: (focusMode) => set({ focusMode }),
  setTypewriterMode: (typewriterMode) => set({ typewriterMode }),
  setReadOnlyMode: (readOnlyMode) => set({ readOnlyMode }),
  setAutoSave: (autoSave) => set({ autoSave }),
  setAutoSaveDelayMs: (autoSaveDelayMs) => set({ autoSaveDelayMs }),
  setFontSize: (fontSize) => set({ fontSize }),
  setEditorFont: (editorFont) => set({ editorFont }),
  setMonoFont: (monoFont) => set({ monoFont }),
  setLineHeight: (lineHeight) => set({ lineHeight }),
  setSpellcheck: (spellcheck) => set({ spellcheck }),
  setContentWidth: (contentWidth) => set({ contentWidth }),
  setInlineMath: (inlineMath) => set({ inlineMath }),
  setBlockMath: (blockMath) => set({ blockMath }),
  setMermaidDiagrams: (mermaidDiagrams) => set({ mermaidDiagrams }),
  setPreferRelativeImages: (preferRelativeImages) => set({ preferRelativeImages }),
  setImageDotSlash: (imageDotSlash) => set({ imageDotSlash }),
  setDefaultLineEnding: (defaultLineEnding) => set({ defaultLineEnding }),
  setOpenExportFolder: (openExportFolder) => set({ openExportFolder }),
  setExportBareHtml: (exportBareHtml) => set({ exportBareHtml }),
  setAutoPair: (autoPair) => set({ autoPair }),
  setSmartPaste: (smartPaste) => set({ smartPaste }),
  setSplitPreview: (splitPreview) => set({ splitPreview }),
  setCustomTheme: (customTheme) => set({ customTheme }),
  setAutoCheckUpdates: (autoCheckUpdates) => set({ autoCheckUpdates }),
  setTabViews: (tabViews) => set({ tabViews }),
  setSettingsOpen: (settingsOpen, section, settingsTarget) =>
    set((state) => ({
      settingsOpen,
      settingsTarget,
      settingsSection: section ?? state.settingsSection,
    })),
  setSettingsSection: (settingsSection) => set({ settingsSection }),
  setAiPanelOpen: (aiPanelOpen) => set({ aiPanelOpen }),
  toggleAiPanel: () => set((state) => ({ aiPanelOpen: !state.aiPanelOpen })),
  setAiPanelWidth: (width) => set({ aiPanelWidth: Math.min(panelSizes.ai.max, Math.max(panelSizes.ai.min, Math.round(width))) }),
  setPaletteOpen: (paletteOpen, mode) =>
    set((state) => ({ paletteOpen, paletteMode: mode ?? state.paletteMode })),
  setShortcutsOpen: (shortcutsOpen) => set({ shortcutsOpen }),
  setAboutOpen: (aboutOpen) => set({ aboutOpen }),
  setRoot: (root) => set(state => state.root === root ? state : { root, searchOptions: { ...state.searchOptions, directory: "" }, searchQuery: "", searchScroll: 0, searchCache: null }),
  setRecent: (recentRoots) => set({ recentRoots }),
  setTree: (tree) => set({ tree }),
  setExpanded: (path, expanded) => set((state) => ({ expanded: { ...state.expanded, [path]: expanded } })),
  updateChildren: (path, children) =>
    set((state) => ({
      tree: state.tree && (state.tree.path === path ? { ...state.tree, children } : mapChildren(state.tree, path, children)),
    })),
  setTabs: (tabs) => set({ tabs }),
  setActive: (activeId) => set(state => ({ activeId, status: activeId === state.activeId ? state.status : "" })),
  setDirty: (id, dirty) => set((state) => ({ dirty: { ...state.dirty, [id]: dirty } })),
  bumpDoc: (id) => set((state) => ({ docGen: { ...state.docGen, [id]: (state.docGen[id] ?? 0) + 1 } })),
  setFind: (findOpen, replace) => set((state) => ({ findOpen, findRequest: state.findRequest + Number(findOpen), replaceOpen: !activeReadOnly(state) && (replace ?? state.replaceOpen) })),
  setStatus: (status) => set({ status }),
  setToast: (toast) => set({ toast }),
  setDialog: (dialog) => set({ dialog: dialog ?? pendingDialogs.shift() ?? null }),
}))

// Background prompts must not orphan the promise of the visible dialog.
const pendingDialogs: DialogRequest[] = []

export function askDialog(request: Omit<DialogRequest, "resolve">): Promise<{ action: string; value: string }> {
  return new Promise((resolve) => {
    const state = useWorkspace.getState()
    const dialog = { ...request, resolve }
    if (state.dialog) pendingDialogs.push(dialog)
    else state.setDialog(dialog)
  })
}

if (import.meta.hot) {
  ;(window as unknown as { __vialoStore?: typeof useWorkspace }).__vialoStore = useWorkspace
}
