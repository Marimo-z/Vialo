import { systemEncoding, type TextEncoding, type Priority } from "./textFiles"
import type { ThemePalettes } from "../themes"
import { Channel, convertFileSrc, invoke } from "@tauri-apps/api/core"
import { listen } from "@tauri-apps/api/event"
import { getCurrentWindow } from "@tauri-apps/api/window"
import { openUrl } from "@tauri-apps/plugin-opener"
import type { ImageEdit } from "./lib/noteResources"

export type LineEnding = "lf" | "crlf"
export type SpaceTab = {
  id: string; path: string | null; sourceMode: boolean; draft: boolean; baseline?: string
  view?: { cursor: number; scrollTop: number }
}
export type Space = { expanded?: string[]; scroll?: number; id: string; root: string; pinned: boolean; tabs: SpaceTab[]; active: string | null }
export type StoredVersion = {
  time: number; path: string; archived: number | null; named: { title: string } | null; size: number; modified: string
}
export type StorageReport = { missing: string[]; versions: StoredVersion[]; drafts: number; removed: number; skipped: number; failed: number }
export type Draft = { encoding?: TextEncoding; text: string; lineEnding: LineEnding; sourcePath: string | null }
export type LineEndingChoice = "auto" | LineEnding
export type ThemeChoice = "system" | "light" | "dark"
export type LangCode = "zh" | "zh-TW" | "en" | "ja" | "ko"
export type CustomLocale = `custom:${string}`
export type LocaleChoice = "system" | LangCode | CustomLocale
export const LANG_CODES: LangCode[] = ["zh", "zh-TW", "en", "ja", "ko"]
export const LOCALE_CHOICES: LocaleChoice[] = ["system", ...LANG_CODES]

export function isLangCode(value: string): value is LangCode {
  return (LANG_CODES as string[]).includes(value)
}

export function isLocaleChoice(value: string): value is LocaleChoice {
  return value === "system" || isLangCode(value) || /^custom:[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)
}

export type DirEntry = {
  name: string
  path: string
  isDir: boolean
  hasChildren?: boolean
}

export type NoteFile = {
  encoding?: TextEncoding
  large?: boolean
  text: string
  lineEnding: LineEnding
}

export type ContentWidth = "narrow" | "normal" | "wide"

export type Settings = {
  theme: ThemeChoice
  palettes?: ThemePalettes
  locale: LocaleChoice
  sidebarCollapsed: boolean
  sidebarWidth: number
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
  showImages?: boolean
  imageDotSlash: boolean
  newEncoding?: TextEncoding
  fallbackEncoding?: Priority
  defaultLineEnding: LineEndingChoice
  openExportFolder: boolean
  exportBareHtml: boolean
  autoPair: boolean
  smartPaste: boolean
  showBackToTop: boolean
  splitPreview: boolean
  customTheme: boolean
  autoCheckUpdates: boolean
  sidebarMode?: "files" | "outline" | "search"
  filesView?: "tree" | "list"
  foldersFirst?: boolean
  fileSortKey?: "name" | "title"
  fileSortReverse?: boolean
  tabViews: Record<string, { cursor: number; scrollTop: number }>
  aiPanelOpen?: boolean
  aiPanelWidth?: number
  recentRoots: string[]
  lastRoot: string | null
  openTabs: string[]
  activeTab: string | null
}

export type AiPreset = string

export type AiProvider = {
  id: string
  name: string
  preset: AiPreset
  baseUrl: string
  apiKey: string
  model: string
  temperature?: number
}

export type AiPromptKey = "chat" | "write" | "polish" | "concise" | "formal" | "expand" | "fix"

export type AiPrompts = Partial<Record<AiPromptKey, string>>

export type AiConfig = {
  providers: AiProvider[]
  activeProviderId: string | null
  prompts?: AiPrompts
}

export type AiChatMessage = {
  role: string
  content: string
}

export type OpenedNote = NoteFile & {
  path: string
  root: string
  rootChanged: boolean
  text: string
  lineEnding: LineEnding
}

export type SavedNote = {
  path: string
  root: string
  rootChanged: boolean
  imagePaths?: string[]
}

export type FileBytes = {
  base64: string
  mime: string
  bytes: number
}

export type SearchHit = {
  column?: number
  highlight?: [number, number] | null
  path: string
  line: number
  text: string
}

export type SessionPatch = {
  theme: ThemeChoice
  palettes?: ThemePalettes
  locale: LocaleChoice
  sidebarCollapsed: boolean
  sidebarWidth: number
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
  showImages?: boolean
  imageDotSlash: boolean
  newEncoding?: TextEncoding
  fallbackEncoding?: Priority
  defaultLineEnding: LineEndingChoice
  openExportFolder: boolean
  exportBareHtml: boolean
  autoPair: boolean
  smartPaste: boolean
  showBackToTop: boolean
  splitPreview: boolean
  customTheme: boolean
  autoCheckUpdates: boolean
  sidebarMode: "files" | "outline" | "search"
  filesView: "tree" | "list"
  foldersFirst: boolean
  fileSortKey: "name" | "title"
  fileSortReverse: boolean
  tabViews: Record<string, { cursor: number; scrollTop: number }>
  aiPanelOpen: boolean
  aiPanelWidth: number
  lastRoot: string | null
  openTabs: string[]
  activeTab: string | null
}

export type NamedVersion = { time: number; title: string; description: string; size: number }
export type VersionAction =
  | { kind: "create"; title: string; description: string; text: string }
  | { kind: "edit"; time: number; title: string; description: string }
  | { kind: "delete"; time: number }

export let fallbackEncoding: Priority = "system"
export function setEncodingPriority(value: Priority) { fallbackEncoding = value }
function preferred() {
  return fallbackEncoding === "system" ? systemEncoding(navigator.language) : fallbackEncoding
}

export type ExportResult = { path: string; revealFailed: boolean }

export const api = {
  availableUpdate: () => invoke<string | null>("available_update"),
  downloadUpdate: (tag: string, onProgress: (percent: number) => void) => {
    const progress = new Channel<number>()
    progress.onmessage = onProgress
    return invoke<void>("download_update", { tag, progress })
  },
  finishUpdate: (install: boolean) => invoke<void>("finish_update", { install }),
  languageFiles: () => invoke<Record<string, string>>("language_files"),
  languageDialog: (title: string, template?: string) =>
    invoke<string | null>("language_dialog", { title, template }),
  manageLanguage: (id: string, action: "read" | "write" | "folder" | "remove", data?: string) =>
    invoke<string | null>("manage_language", { id, action, data }),
  checkpointDraft: (id: string, draft: Draft | null) => invoke<void>("checkpoint_draft", { id, draft }),
  recoverDrafts: (ids?: string[], exclude?: string[]) => invoke<Array<Draft & { id: string }>>("recover_drafts", { ids, exclude }),
  spaces: (update?: Space) => invoke<Space[]>("spaces", { update }),
  activateSpace: (path: string) => invoke<void>("activate_space", { path }),
  storageReport: (clean?: StoredVersion[]) => invoke<StorageReport>("storage_report", { clean }),
  linkHistory: (from: string, to: string) => invoke<boolean>("link_history", { from, to }),
  offlineSpaces: (remove?: string[]) => invoke<string[]>("offline_spaces", { remove }),
  storedText: (time: number) => invoke<string>("stored_text", { time }),
  pickFolder: (title: string) => invoke<string | null>("pick_folder", { title }),
  openKnownRoot: (path: string) => invoke<string>("open_known_root", { path }),
  pickMarkdownFile: (title: string, currentRoot: string | null) =>
    invoke<OpenedNote | null>("pick_markdown_file", { title, currentRoot, preferred: preferred() }),
  openExternalNote: (path: string, currentRoot: string | null) =>
    invoke<OpenedNote>("open_external_note", { path, currentRoot, preferred: preferred() }),
  takePendingOpenFiles: () => invoke<string[]>("take_pending_open_files"),
  onWorkspaceDrop: (handler: (phase: "enter" | "leave" | "drop") => void) =>
    listen<"enter" | "leave" | "drop">("workspace-drop", (event) => handler(event.payload)),
  takeDrop: () => invoke<{ folder: string | null; notes: string[]; images?: { base64: string; mime: string }[]; skipped: number }>("take_drop"),
  onOpenFiles: (handler: (paths: string[]) => void) =>
    listen<string[]>("open-files", (event) => handler(event.payload)),
  listDir: (path: string) => invoke<DirEntry[]>("list_dir", { path }),
  readNote: (path: string, forced?: TextEncoding) => invoke<NoteFile>("read_note", { path, forced, preferred: preferred() }),
  writeNote: (path: string, text: string, lineEnding: LineEnding, expected?: string | null, skipHistory = false, forceHistory = false, encoding?: TextEncoding, sourceEncoding?: TextEncoding) =>
    invoke<void>("write_note", { path, text, lineEnding, expected, skipHistory, forceHistory, encoding, sourceEncoding }),
  workspaceFavorites: (root: string, paths?: string[]) =>
    invoke<{ paths: string[] | null; missing: string[] }>("workspace_favorites", { root, paths }),
  changeVersion: (path: string, action: VersionAction) =>
    invoke<{ time: number | null; duplicate: boolean }>("change_version", { path, action }),
  previewRetention: (path: string, preview: { days: number; count: number; mb: number }) =>
    invoke<number>("note_history", { path, preview }),
  retryHistory: () => invoke<void>("retry_history"),
  historyText: (path: string, time: number) => invoke<string>("history_text", { path, time }),
  history: (path: string, time?: number, settings?: { days: number; count: number; mb: number }) =>
    invoke<{ times: number[]; named: NamedVersion[]; text: string | null; limits: { days: number; count: number; mb: number } }>("note_history", { path, time, settings }),
  createEntry: (parent: string, name: string, isDir: boolean, encoding?: TextEncoding) =>
    invoke<string>("create_entry", { parent, name, isDir, encoding }),
  renamePath: (path: string, newName: string, destinationDir?: string) => invoke<[string, boolean]>("rename_path", { path, newName, destinationDir }),
  deletePath: (path: string) => invoke<boolean | void>("delete_path", { path }),
  revealPath: (path: string) => invoke<void>("reveal_path", { path }),
  writeImage: (notePath: string, bytesB64: string, ext: string) =>
    invoke<string>("write_image", { notePath, bytesB64, ext }),
  previewImage: (path: string, external = false) => invoke<[string, number]>("preview_image", { path, external }),
  exposeImage: (path: string) => invoke<string>("expose_image", { path }),
  readBytes: (path: string) => invoke<FileBytes>("read_bytes", { path }),
  saveNoteAs: (request: {
    encoding?: TextEncoding
    title: string
    text: string
    lineEnding: LineEnding
    suggestedName: string
    currentRoot: string | null
    notePath: string | null
    images: ImageEdit[]
  }) => invoke<SavedNote | null>("save_note_as", { request }),
  exportHtml: (title: string, html: string, suggestedName: string, notePath: string | null, images: ImageEdit[], reveal: string) =>
    invoke<ExportResult | null>("export_html", { title, html, suggestedName, notePath, images, reveal }),
  searchNotes: (root: string, query: string, options?: { sensitive: boolean; regex: boolean; drafts: Record<string, string> }) =>
    invoke<SearchHit[]>("search_notes", { root, query, options: { ...options, preferred: preferred() } }),
  loadSettings: () => invoke<Settings>("load_settings"),
  saveSession: (patch: SessionPatch) => invoke<void>("save_session", { patch }),
  loadAiConfig: () => invoke<AiConfig>("load_ai_config"),
  saveAiConfig: (config: AiConfig) => invoke<void>("save_ai_config", { config }),
  aiChatStream: (request: { messages: AiChatMessage[]; provider?: AiProvider }) =>
    invoke<number>("ai_chat_stream", { request }),
  aiCancel: (requestId: number) => invoke<void>("ai_cancel", { requestId }),
  clearRecentRoots: () => invoke<void>("clear_recent_roots"),
  openThemesFolder: () => invoke<void>("open_themes_folder"),
  readCustomTheme: () => invoke<string>("read_custom_theme"),
  imageSrc: (path: string) => convertFileSrc(path),
  openExternal: (url: string) => openUrl(url),
  onSpaceMove: (handler: (root:string,from:string,to:string) => void) =>
    listen<[string,string,string]>("workspace-move", event => handler(...event.payload)),
  onFilesChanged: (handler: (paths: string[]) => void) => listen<string[]>("fs-changed", (event) => handler(event.payload)),
  isFullscreen: () => getCurrentWindow().isFullscreen(),
  toggleFullscreen: async () => {
    const win = getCurrentWindow()
    await win.setFullscreen(!await win.isFullscreen())
  },
  openDevtools: () => invoke<void>("open_devtools"),
  isAlwaysOnTop: () => getCurrentWindow().isAlwaysOnTop(),
  setAlwaysOnTop: (enabled: boolean) => getCurrentWindow().setAlwaysOnTop(enabled),
  setTitle: (title: string) => getCurrentWindow().setTitle(title),
  onCloseRequested: (handler: (event: { preventDefault: () => void }) => void | Promise<void>) =>
    getCurrentWindow().onCloseRequested(handler),
  destroyWindow: () => getCurrentWindow().destroy(),
}

export function errorMessage(error: unknown): string {
  if (typeof error === "string") return error
  if (error && typeof error === "object" && "message" in error) return String((error as { message: unknown }).message)
  return String(error)
}
