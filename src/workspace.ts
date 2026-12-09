import {
  api,
  errorMessage,
  type ContentWidth,
  type LineEnding,
  type LineEndingChoice,
  type LocaleChoice,
  type NoteFile,
  type ThemeChoice,
} from "./api"
import { documents } from "./docs"
import { editorBridge } from "./editor/bridge"
import { buildExportDocument, INLINE_LIMIT } from "./export/html"
import { bindLocaleReader, currentLang, explainError, t } from "./i18n"
import {
  baseName,
  bytesToBase64,
  extensionForMime,
  formatImageSrc,
  noteTitle,
  parentDir,
  pathStartsWith,
  resolveNoteUrl,
  samePath,
} from "./lib/paths"
import { askDialog, useWorkspace, type FileSort, type TreeNode } from "./store"

bindLocaleReader(() => useWorkspace.getState().locale)

let tabCount = 0
const saveTimers = new Map<string, number>()
const saveInFlight = new Set<string>()
/** Paths we just wrote ourselves; suppress echo fs-changed refresh/conflict for a short window. */
const recentSelfWrites = new Map<string, number>()
const SELF_WRITE_TTL_MS = 2000
let statusClearTimer = 0

function normalizeWatchPath(path: string): string {
  return path.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase()
}

function rememberSelfWrite(path: string) {
  recentSelfWrites.set(normalizeWatchPath(path), Date.now() + SELF_WRITE_TTL_MS)
}

function isRecentSelfWrite(path: string): boolean {
  const key = normalizeWatchPath(path)
  const until = recentSelfWrites.get(key)
  if (!until) return false
  if (Date.now() > until) {
    recentSelfWrites.delete(key)
    return false
  }
  return true
}

function pruneSelfWrites() {
  const now = Date.now()
  for (const [path, until] of recentSelfWrites) {
    if (until <= now) recentSelfWrites.delete(path)
  }
}

function setSaveStatus(message: string, clearAfterMs = 0) {
  useWorkspace.getState().setStatus(message)
  if (statusClearTimer) window.clearTimeout(statusClearTimer)
  statusClearTimer = 0
  if (clearAfterMs > 0) {
    statusClearTimer = window.setTimeout(() => {
      if (useWorkspace.getState().status === message) useWorkspace.getState().setStatus("")
      statusClearTimer = 0
    }, clearAfterMs)
  }
}

function nextId() {
  tabCount += 1
  return `note-${Date.now().toString(36)}-${tabCount}`
}

export function platformEnding(): LineEnding {
  return typeof navigator !== "undefined" && /win/i.test(navigator.platform || navigator.userAgent) ? "crlf" : "lf"
}

export function defaultEnding(): LineEnding {
  const choice = useWorkspace.getState().defaultLineEnding
  if (choice === "lf" || choice === "crlf") return choice
  return platformEnding()
}

export function explain(error: unknown) {
  return explainError(errorMessage(error))
}

export function applyTheme(theme: ThemeChoice) {
  const dark = theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches)
  document.documentElement.dataset.theme = dark ? "dark" : "light"
  applyDocumentLang()
}

export function applyDocumentLang() {
  document.documentElement.lang = currentLang() === "zh" ? "zh-CN" : "en"
}

const WIDTH_MAP: Record<ContentWidth, string> = {
  narrow: "600px",
  normal: "720px",
  wide: "880px",
}

export function applyTypography(fontSize = useWorkspace.getState().fontSize, contentWidth = useWorkspace.getState().contentWidth) {
  const root = document.documentElement.style
  root.setProperty("--editor-font-size", `${fontSize}px`)
  root.setProperty("--content-width", WIDTH_MAP[contentWidth] ?? WIDTH_MAP.normal)
  root.setProperty("--content-pad-x", contentWidth === "wide" ? "48px" : contentWidth === "narrow" ? "36px" : "40px")
  root.setProperty("--content-pad-y", fontSize >= 21 ? "64px" : "56px")
}

function toast(message: string) {
  useWorkspace.getState().setToast(message)
  window.setTimeout(() => {
    if (useWorkspace.getState().toast === message) useWorkspace.getState().setToast(null)
  }, 3200)
}

function toNode(entry: { name: string; path: string; isDir: boolean; hasChildren?: boolean }): TreeNode {
  return {
    name: entry.name,
    path: entry.path,
    isDir: entry.isDir,
    children: entry.isDir ? (entry.hasChildren === false ? [] : null) : null,
  }
}

function activeTab() {
  const state = useWorkspace.getState()
  return state.tabs.find((tab) => tab.id === state.activeId) ?? null
}

export async function showRoot(root: string) {
  const entries = await api.listDir(root)
  useWorkspace.getState().setRoot(root)
  useWorkspace.getState().setTree({ name: baseName(root), path: root, isDir: true, children: entries.map(toNode) })
  useWorkspace.getState().setExpanded(root, true)
  const recent = [root, ...useWorkspace.getState().recentRoots.filter((item) => !samePath(item, root))].slice(0, 12)
  useWorkspace.getState().setRecent(recent)
}

export async function collectMarkdownFiles(rootPath: string) {
  const notes: { name: string; path: string }[] = []
  const skip = new Set([".git", "node_modules", "target", "dist", ".vialo", ".trash"])
  async function walk(dir: string) {
    const entries = await api.listDir(dir)
    for (const entry of entries) {
      if (entry.isDir) {
        if (!skip.has(entry.name) && !entry.name.startsWith(".")) await walk(entry.path)
        continue
      }
      if (/\.(md|markdown)$/i.test(entry.name)) notes.push({ name: entry.name, path: entry.path })
    }
  }
  await walk(rootPath)
  notes.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }))
  return notes
}

export function toggleFilesView() {
  const current = useWorkspace.getState().filesView
  useWorkspace.getState().setFilesView(current === "tree" ? "list" : "tree")
  void persistPreference()
}

export function setSidebarMode(mode: "files" | "outline" | "search") {
  useWorkspace.getState().setSidebarMode(mode)
  void persistPreference()
}

export function updateFileSort(mutator: (prev: FileSort) => FileSort) {
  useWorkspace.getState().setFileSort(mutator)
  void persistPreference()
}

export async function refreshTree() {
  const root = useWorkspace.getState().root
  if (!root) return
  await reloadDirectory(root)
}

async function reloadDirectory(path: string) {
  const entries = await api.listDir(path)
  useWorkspace.getState().updateChildren(path, entries.map(toNode))
  const expanded = useWorkspace.getState().expanded
  for (const entry of entries) {
    if (entry.isDir && expanded[entry.path]) await reloadDirectory(entry.path)
  }
}

export async function toggleDirectory(node: TreeNode) {
  const open = useWorkspace.getState().expanded[node.path]
  if (open) {
    useWorkspace.getState().setExpanded(node.path, false)
    return
  }
  if (!node.children) {
    const entries = await api.listDir(node.path)
    useWorkspace.getState().updateChildren(node.path, entries.map(toNode))
  }
  useWorkspace.getState().setExpanded(node.path, true)
}

export function openTabFromNote(path: string, note: NoteFile, focus = true) {
  const existing = useWorkspace.getState().tabs.find((tab) => tab.path && samePath(tab.path, path))
  if (existing) {
    if (focus) {
      useWorkspace.getState().setActive(existing.id)
      syncWindowTitle()
    }
    return existing.id
  }
  const id = nextId()
  documents.create(id, note.text, note.lineEnding)
  useWorkspace.getState().setTabs([...useWorkspace.getState().tabs, { id, path, lineEnding: note.lineEnding, sourceMode: false }])
  if (focus) {
    useWorkspace.getState().setActive(id)
    syncWindowTitle()
  }
  return id
}

export function newUntitled() {
  const id = nextId()
  const lineEnding = defaultEnding()
  documents.create(id, "", lineEnding)
  useWorkspace.getState().setTabs([...useWorkspace.getState().tabs, { id, path: null, lineEnding, sourceMode: false }])
  useWorkspace.getState().setActive(id)
  useWorkspace.getState().setStatus(t("unsaved"))
  syncWindowTitle()
}

export async function openFolder() {
  try {
    const root = await api.pickFolder(t("openFolder"))
    if (root) await showRoot(root)
  } catch (error) {
    toast(explain(error))
  }
}

export async function openRecent(path: string) {
  try {
    const root = await api.openKnownRoot(path)
    await showRoot(root)
  } catch (error) {
    toast(explain(error))
  }
}

export async function openFile() {
  try {
    const opened = await api.pickMarkdownFile(t("openFile"), useWorkspace.getState().root)
    if (!opened) return
    if (!useWorkspace.getState().root || opened.rootChanged) await showRoot(opened.root)
    openTabFromNote(opened.path, opened, true)
  } catch (error) {
    toast(explain(error))
  }
}

export async function openPath(path: string) {
  const existing = useWorkspace.getState().tabs.find((tab) => tab.path && samePath(tab.path, path))
  if (existing && existing.id === useWorkspace.getState().activeId) return
  try {
    const note = await api.readNote(path)
    openTabFromNote(path, note, true)
  } catch (error) {
    toast(explain(error))
  }
}

export async function openPathAtLine(path: string, line: number) {
  try {
    const note = await api.readNote(path)
    const id = openTabFromNote(path, note, true)
    const text = documents.get(id)?.text ?? note.text
    let pos = 0
    const lines = text.split("\n")
    const target = Math.max(1, Math.min(line, lines.length))
    for (let index = 1; index < target; index += 1) pos += lines[index - 1].length + 1
    documents.setCursor(id, target)
    window.requestAnimationFrame(() => {
      window.setTimeout(() => editorBridge.current?.scrollTo(pos), 20)
    })
  } catch (error) {
    toast(explain(error))
  }
}

export function openGlobalSearch() {
  if (useWorkspace.getState().sidebarCollapsed) useWorkspace.getState().setSidebarCollapsed(false)
  setSidebarMode("search")
}

async function saveTab(id: string) {
  const tab = useWorkspace.getState().tabs.find((item) => item.id === id)
  const doc = documents.get(id)
  if (!tab?.path || !doc || doc.text === doc.savedText) return
  if (saveInFlight.has(id)) {
    if (useWorkspace.getState().autoSave) scheduleSave(id)
    return
  }
  const text = doc.text
  const path = tab.path
  const ending = doc.lineEnding
  saveInFlight.add(id)
  setSaveStatus(t("saving"))
  try {
    await api.writeNote(path, text, ending)
    rememberSelfWrite(path)
    const current = documents.get(id)
    if (!current) return
    if (current.text === text) {
      documents.markSaved(id, text)
      useWorkspace.getState().setDirty(id, false)
      setSaveStatus(t("saved"), 2400)
      syncWindowTitle()
    } else if (useWorkspace.getState().autoSave) {
      scheduleSave(id)
    } else {
      setSaveStatus(t("unsaved"))
    }
  } finally {
    saveInFlight.delete(id)
  }
}

function clearSaveTimer(id: string) {
  window.clearTimeout(saveTimers.get(id))
  saveTimers.delete(id)
}

function scheduleSave(id: string) {
  if (!useWorkspace.getState().autoSave) {
    clearSaveTimer(id)
    setSaveStatus(t("unsaved"))
    return
  }
  clearSaveTimer(id)
  setSaveStatus(t("unsaved"))
  saveTimers.set(
    id,
    window.setTimeout(() => {
      void saveTab(id).catch((error) => {
        setSaveStatus(t("unsaved"))
        toast(explain(error))
      })
    }, 900),
  )
}

export async function setAutoSave(on: boolean) {
  useWorkspace.getState().setAutoSave(on)
  if (!on) {
    for (const id of [...saveTimers.keys()]) clearSaveTimer(id)
    const tab = activeTab()
    if (tab && documents.isDirty(tab.id)) setSaveStatus(t("unsaved"))
  } else {
    for (const tab of useWorkspace.getState().tabs) {
      if (tab.path && documents.isDirty(tab.id)) scheduleSave(tab.id)
    }
  }
  void persistPreference()
}

export function toggleAutoSave() {
  void setAutoSave(!useWorkspace.getState().autoSave)
}

export async function saveActive() {
  const tab = activeTab()
  if (!tab) return
  if (!tab.path) {
    await saveActiveAs()
    return
  }
  window.clearTimeout(saveTimers.get(tab.id))
  try {
    await saveTab(tab.id)
  } catch (error) {
    toast(explain(error))
  }
}

export async function saveActiveAs() {
  const tab = activeTab()
  if (!tab) return false
  return saveAs(tab.id)
}

async function saveAs(id: string) {
  const tab = useWorkspace.getState().tabs.find((item) => item.id === id)
  const doc = documents.get(id)
  if (!tab || !doc) return false
  try {
    const saved = await api.saveNoteAs(t("saveAs"), doc.text, doc.lineEnding, tab.path ? baseName(tab.path) : t("untitled"), useWorkspace.getState().root)
    if (!saved) return false
    rememberSelfWrite(saved.path)
    documents.markSaved(id, doc.text)
    useWorkspace.getState().setDirty(id, false)
    useWorkspace.getState().setTabs(useWorkspace.getState().tabs.map((item) => item.id === id ? { ...item, path: saved.path } : item))
    setSaveStatus(t("saved"), 2400)
    syncWindowTitle()
    if (!useWorkspace.getState().root || saved.rootChanged) await showRoot(saved.root)
    else await refreshTree()
    return true
  } catch (error) {
    toast(explain(error))
    return false
  }
}

export async function flushAll() {
  const ids = useWorkspace.getState().tabs.map((tab) => tab.id)
  for (const id of ids) {
    window.clearTimeout(saveTimers.get(id))
    try {
      await saveTab(id)
    } catch (error) {
      toast(explain(error))
    }
  }
}

async function confirmCloseDirty(id: string): Promise<boolean> {
  if (!documents.isDirty(id)) return true
  const tab = useWorkspace.getState().tabs.find((item) => item.id === id)
  if (!tab) return true
  clearSaveTimer(id)
  const choice = await askDialog({
    title: t("save"),
    body: t("unsavedConfirmBody"),
    actions: [
      { id: "save", label: t("save"), tone: "primary" },
      { id: "discard", label: t("discard"), tone: "secondary" },
      { id: "cancel", label: t("cancel"), tone: "ghost" },
    ],
  })
  if (choice.action === "cancel") return false
  if (choice.action === "discard") return true
  if (!tab.path) {
    const saved = await saveAs(id)
    return saved
  }
  try {
    await saveTab(id)
    return !documents.isDirty(id)
  } catch (error) {
    toast(explain(error))
    return false
  }
}

export async function closeTab(id: string) {
  if (!(await confirmCloseDirty(id))) return
  window.clearTimeout(saveTimers.get(id))
  documents.remove(id)
  editorBridge.current?.forget(id)
  const tabs = useWorkspace.getState().tabs.filter((item) => item.id !== id)
  useWorkspace.getState().setTabs(tabs)
  if (useWorkspace.getState().activeId === id) {
    useWorkspace.getState().setActive(tabs[tabs.length - 1]?.id ?? null)
  }
  syncWindowTitle()
}

export async function activateTab(id: string) {
  if (useWorkspace.getState().activeId === id) return
  useWorkspace.getState().setActive(id)
  syncWindowTitle()
}

export function cycleTab(direction: number) {
  const state = useWorkspace.getState()
  if (!state.tabs.length || !state.activeId) return
  const index = state.tabs.findIndex((tab) => tab.id === state.activeId)
  const next = (index + direction + state.tabs.length) % state.tabs.length
  void activateTab(state.tabs[next].id)
}

export function toggleSource() {
  const tab = activeTab()
  if (!tab) return
  if (useWorkspace.getState().splitPreview) {
    useWorkspace.getState().setSplitPreview(false)
    void persistPreference()
  }
  useWorkspace.getState().setTabs(useWorkspace.getState().tabs.map((item) => item.id === tab.id ? { ...item, sourceMode: !item.sourceMode } : item))
}

export function toggleSplitPreview() {
  const next = !useWorkspace.getState().splitPreview
  useWorkspace.getState().setSplitPreview(next)
  if (next) {
    const tab = activeTab()
    if (tab && !tab.sourceMode) {
      useWorkspace.getState().setTabs(
        useWorkspace.getState().tabs.map((item) => (item.id === tab.id ? { ...item, sourceMode: true } : item)),
      )
    }
  }
  void persistPreference()
}

export function toggleSidebar() {
  useWorkspace.getState().setSidebarCollapsed(!useWorkspace.getState().sidebarCollapsed)
  void persistPreference()
}

export async function createEntry(parent: string, isDir: boolean) {
  const choice = await askDialog({
    title: isDir ? t("newFolderPrompt") : t("newFilePrompt"),
    value: "",
    placeholder: isDir ? "notes" : "note.md",
    actions: [
      { id: "cancel", label: t("cancel"), tone: "ghost" },
      { id: "ok", label: t("confirm"), tone: "primary" },
    ],
  })
  if (choice.action !== "ok") return
  const name = choice.value.trim() || (isDir ? "notes" : "untitled")
  try {
    const path = await api.createEntry(parent, name, isDir)
    if (!isDir) {
      openTabFromNote(path, { text: "", lineEnding: defaultEnding() }, true)
    }
    await reloadDirectory(parent)
  } catch (error) {
    toast(explain(error))
  }
}

export async function renameEntry(path: string) {
  const choice = await askDialog({
    title: t("renamePrompt"),
    value: baseName(path).replace(/\.md$/i, ""),
    actions: [
      { id: "cancel", label: t("cancel"), tone: "ghost" },
      { id: "ok", label: t("rename"), tone: "primary" },
    ],
  })
  if (choice.action !== "ok" || !choice.value.trim()) return
  try {
    const next = await api.renamePath(path, choice.value.trim())
    retarget(path, next)
    await refreshTree()
  } catch (error) {
    toast(explain(error))
  }
}

function retarget(from: string, to: string) {
  const separator = to.includes("\\") ? "\\" : "/"
  useWorkspace.getState().setTabs(useWorkspace.getState().tabs.map((tab) => {
    if (!tab.path) return tab
    if (samePath(tab.path, from)) return { ...tab, path: to }
    if (!pathStartsWith(tab.path, from)) return tab
    const suffix = tab.path.replace(/\\/g, "/").slice(from.replace(/\\/g, "/").replace(/\/+$/, "").length)
    return { ...tab, path: `${to.replace(/[\\/]+$/, "")}${suffix.replace(/\//g, separator)}` }
  }))
}

export async function deleteEntry(path: string) {
  const choice = await askDialog({
    title: t("deleteTitle"),
    body: t("deleteBody"),
    actions: [
      { id: "cancel", label: t("cancel"), tone: "ghost" },
      { id: "delete", label: t("delete"), tone: "danger" },
    ],
  })
  if (choice.action !== "delete") return
  try {
    await api.deletePath(path)
    const doomed = useWorkspace.getState().tabs.filter((tab) => tab.path && (samePath(tab.path, path) || pathStartsWith(tab.path, path)))
    for (const tab of doomed) {
      documents.remove(tab.id)
      editorBridge.current?.forget(tab.id)
    }
    const tabs = useWorkspace.getState().tabs.filter((tab) => !doomed.some((item) => item.id === tab.id))
    useWorkspace.getState().setTabs(tabs)
    if (!tabs.some((tab) => tab.id === useWorkspace.getState().activeId)) {
      useWorkspace.getState().setActive(tabs[tabs.length - 1]?.id ?? null)
    }
    await refreshTree()
  } catch (error) {
    toast(explain(error))
  }
}

export async function reveal(path: string) {
  try {
    await api.revealPath(path)
  } catch (error) {
    toast(explain(error))
  }
}

export async function duplicateEntry(path: string) {
  try {
    const note = await api.readNote(path)
    const parent = parentDir(path)
    const name = baseName(path)
    const match = /^(.*?)(\.[^.]+)?$/.exec(name)
    const stem = match?.[1] || name
    const ext = match?.[2] || ".md"
    let nextName = `${stem} copy${ext}`
    let created = ""
    for (let attempt = 1; attempt <= 20; attempt += 1) {
      try {
        created = await api.createEntry(parent, nextName, false)
        break
      } catch {
        nextName = `${stem} copy ${attempt + 1}${ext}`
      }
    }
    if (!created) throw new Error("duplicate failed")
    await api.writeNote(created, note.text, note.lineEnding)
    rememberSelfWrite(created)
    await refreshTree()
    openTabFromNote(created, note, true)
  } catch (error) {
    toast(explain(error))
  }
}

export async function copyPath(path: string) {
  try {
    await navigator.clipboard.writeText(path)
    toast(t("copiedPath"))
  } catch (error) {
    toast(explain(error))
  }
}

export async function showProperties(path: string) {
  await askDialog({
    title: t("properties"),
    body: path,
    actions: [{ id: "ok", label: t("confirm"), tone: "primary" }],
  })
}

export async function exportActive() {
  const tab = activeTab()
  const doc = tab ? documents.get(tab.id) : undefined
  if (!tab || !doc) return
  const title = noteTitle(tab.path, t("untitled"))
  const noteDir = tab.path ? parentDir(tab.path) : ""
  try {
    const built = await buildExportDocument({
      markdown: doc.text,
      title,
      bare: useWorkspace.getState().exportBareHtml,
      resolveImage: async (src) => {
        if (/^(https?:|data:)/i.test(src)) return { src }
        const absolute = noteDir ? resolveNoteUrl(noteDir, src) : null
        if (!absolute) return { src }
        try {
          const file = await api.readBytes(absolute)
          if (file.bytes <= INLINE_LIMIT && file.mime.startsWith("image/")) {
            return { src: `data:${file.mime};base64,${file.base64}` }
          }
          const fileName = baseName(absolute)
          return { src: `assets/${fileName}`, copy: { source: absolute, fileName } }
        } catch {
          return { src }
        }
      },
    })
    const destination = await api.exportHtml(t("exportHtml"), built.html, `${title}.html`, built.copies)
    if (destination) {
      toast(t("exportDone"))
      if (useWorkspace.getState().openExportFolder) await reveal(destination)
    }
  } catch (error) {
    toast(explain(error))
  }
}

export function cycleLineEnding() {
  const tab = activeTab()
  if (!tab) return
  const next = tab.lineEnding === "lf" ? "crlf" : "lf"
  documents.setLineEnding(tab.id, next)
  useWorkspace.getState().setTabs(
    useWorkspace.getState().tabs.map((item) => (item.id === tab.id ? { ...item, lineEnding: next } : item)),
  )
  useWorkspace.getState().setDirty(tab.id, documents.isDirty(tab.id))
  if (useWorkspace.getState().autoSave && tab.path) scheduleSave(tab.id)
}

async function insertImage(file: File) {
  const tab = activeTab()
  if (!tab?.path) {
    toast(t("saveBeforeImage"))
    return
  }
  try {
    const bytes = new Uint8Array(await file.arrayBuffer())
    const relative = await api.writeImage(tab.path, bytesToBase64(bytes), extensionForMime(file.type))
    const state = useWorkspace.getState()
    const src = formatImageSrc(relative, tab.path, {
      preferRelative: state.preferRelativeImages,
      dotSlash: state.imageDotSlash,
    })
    editorBridge.current?.insert(`![](${src})`)
  } catch (error) {
    toast(explain(error))
  }
}

async function openLink(url: string) {
  try {
    if (/^(https?:|mailto:)/i.test(url)) {
      await api.openExternal(url)
      return
    }
    const tab = activeTab()
    if (!tab?.path) return
    const absolute = resolveNoteUrl(parentDir(tab.path), url.split("#")[0] ?? url)
    if (!absolute || !/\.(md|markdown)$/i.test(absolute)) return
    const note = await api.readNote(absolute)
    openTabFromNote(absolute, note, true)
  } catch (error) {
    toast(explain(error))
  }
}

function onDoc(id: string, text: string, line: number, docChanged: boolean) {
  documents.setCursor(id, line)
  if (!docChanged) return
  const doc = documents.get(id)
  if (!doc || doc.text === text) return
  documents.setText(id, text)
  const dirty = text !== documents.get(id)?.savedText
  useWorkspace.getState().setDirty(id, dirty)
  syncWindowTitle()
  const tab = useWorkspace.getState().tabs.find((item) => item.id === id)
  if (dirty && tab?.path) {
    if (useWorkspace.getState().autoSave) scheduleSave(id)
    else {
      clearSaveTimer(id)
      setSaveStatus(t("unsaved"))
    }
  } else if (dirty && !tab?.path) setSaveStatus(t("unsaved"))
  else if (!dirty && tab?.path) setSaveStatus(t("saved"), 1800)
}

async function onFilesChanged(paths: string[]) {
  pruneSelfWrites()
  const external = paths.filter((path) => !isRecentSelfWrite(path))
  if (!external.length) return

  const root = useWorkspace.getState().root
  if (root && external.some((path) => pathStartsWith(path, root) || samePath(parentDir(path), root))) {
    try {
      await refreshTree()
    } catch {
      /* The tree can be refreshed on the next explicit action. */
    }
  }
  for (const path of external) {
    const tab = useWorkspace.getState().tabs.find((item) => item.path && samePath(item.path, path))
    if (!tab) continue
    let note: NoteFile
    try {
      note = await api.readNote(path)
    } catch {
      continue
    }
    const doc = documents.get(tab.id)
    if (!doc || note.text === doc.text) continue
    if (doc.text !== doc.savedText) {
      window.clearTimeout(saveTimers.get(tab.id))
      const choice = await askDialog({
        title: t("conflictTitle"),
        body: t("conflictBody"),
        actions: [
          { id: "keep", label: t("keepMine"), tone: "ghost" },
          { id: "reload", label: t("reloadDisk"), tone: "primary" },
        ],
      })
      if (choice.action !== "reload") {
        if (useWorkspace.getState().autoSave) scheduleSave(tab.id)
        else setSaveStatus(t("unsaved"))
        continue
      }
    }
    documents.replace(tab.id, note.text, note.lineEnding, true)
    useWorkspace.getState().setDirty(tab.id, false)
    useWorkspace.getState().setTabs(useWorkspace.getState().tabs.map((item) => item.id === tab.id ? { ...item, lineEnding: note.lineEnding } : item))
    editorBridge.current?.forget(tab.id)
    useWorkspace.getState().bumpDoc(tab.id)
  }
}

function captureActiveView() {
  const state = useWorkspace.getState()
  const tab = state.tabs.find((item) => item.id === state.activeId)
  if (!tab?.path || !editorBridge.current) return state.tabViews
  const view = editorBridge.current.getViewState()
  return { ...state.tabViews, [tab.path]: view }
}

let persistTimer = 0
let persistChain: Promise<void> = Promise.resolve()
let persistDirty = false

async function persistSession() {
  const tabViews = captureActiveView()
  useWorkspace.getState().setTabViews(tabViews)
  const state = useWorkspace.getState()
  const openTabs = state.tabs.flatMap((tab) => (tab.path ? [tab.path] : []))
  const active = state.tabs.find((tab) => tab.id === state.activeId)?.path ?? null
  await api.saveSession({
    theme: state.theme,
    locale: state.locale,
    sidebarCollapsed: state.sidebarCollapsed,
    sidebarWidth: state.sidebarWidth,
    toolbarVisible: state.toolbarVisible,
    focusMode: state.focusMode,
    typewriterMode: state.typewriterMode,
    autoSave: state.autoSave,
    fontSize: state.fontSize,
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
    splitPreview: state.splitPreview,
    customTheme: state.customTheme,
    sidebarMode: state.sidebarMode,
    filesView: state.filesView,
    foldersFirst: state.fileSort.foldersFirst,
    fileSortKey: state.fileSort.key,
    fileSortReverse: state.fileSort.reverse,
    tabViews,
    lastRoot: state.root,
    openTabs,
    activeTab: active,
  })
  persistDirty = false
}

function queuePersistSession() {
  persistDirty = true
  window.clearTimeout(persistTimer)
  persistTimer = window.setTimeout(() => {
    persistChain = persistChain
      .catch(() => undefined)
      .then(() => persistSession())
      .catch(() => undefined)
  }, 450)
}

async function flushPersistSession() {
  window.clearTimeout(persistTimer)
  persistTimer = 0
  persistChain = persistChain.catch(() => undefined).then(() => persistSession())
  await persistChain
}

export async function applyCustomTheme(enabled = useWorkspace.getState().customTheme) {
  const style = document.getElementById("vialo-custom-theme") ?? document.createElement("style")
  style.id = "vialo-custom-theme"
  if (!style.parentElement) document.head.appendChild(style)
  if (!enabled) {
    style.textContent = ""
    return
  }
  try {
    style.textContent = await api.readCustomTheme()
  } catch {
    style.textContent = ""
  }
}

let lastWindowTitle = ""

export function syncWindowTitle() {
  const state = useWorkspace.getState()
  const tab = state.tabs.find((item) => item.id === state.activeId) ?? null
  const name = noteTitle(tab?.path ?? null, t("untitled"))
  const dirty = tab && state.dirty[tab.id] ? " •" : ""
  const title = tab ? `${name}${dirty} — Vialo` : "Vialo"
  if (title === lastWindowTitle) return
  lastWindowTitle = title
  void api.setTitle(title)
}

export function toggleToolbar() {
  useWorkspace.getState().setToolbarVisible(!useWorkspace.getState().toolbarVisible)
  void persistPreference()
}

export function toggleFocusMode() {
  useWorkspace.getState().setFocusMode(!useWorkspace.getState().focusMode)
  void persistPreference()
}

export function toggleTypewriterMode() {
  const next = !useWorkspace.getState().typewriterMode
  useWorkspace.getState().setTypewriterMode(next)
  editorBridge.current?.setTypewriter(next)
  void persistPreference()
}

function onKey(event: KeyboardEvent) {
  if (event.key === "Escape") {
    if (useWorkspace.getState().dialog) return
    if (useWorkspace.getState().paletteOpen) {
      useWorkspace.getState().setPaletteOpen(false)
      return
    }
    if (useWorkspace.getState().settingsOpen) {
      useWorkspace.getState().setSettingsOpen(false)
      return
    }
    useWorkspace.getState().setFind(false)
    return
  }
  const mod = event.ctrlKey || event.metaKey
  if (!mod) return
  const key = event.key.toLowerCase()
  const typing = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement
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
  if (key === "f") {
    event.preventDefault()
    useWorkspace.getState().setFind(true, false)
    return
  }
  if (key === "h") {
    event.preventDefault()
    useWorkspace.getState().setFind(true, true)
    return
  }
  if (event.key === "\\" && event.shiftKey) {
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
  if (key === "t" && event.shiftKey) {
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
  if (event.key === "=" || event.key === "+" || event.key === "-") {
    event.preventDefault()
    const sizes = [16, 18, 19, 21, 24]
    const current = useWorkspace.getState().fontSize
    const index = Math.max(0, sizes.indexOf(current as (typeof sizes)[number]))
    const next = event.key === "-" ? sizes[Math.max(0, index - 1)] : sizes[Math.min(sizes.length - 1, index + 1)]
    void setFontSize(next)
    return
  }
  if (key === "0" && !event.shiftKey) {
    event.preventDefault()
    void setFontSize(19)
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
  }
}

let closing = false

export function startWorkspace() {
  let cancelled = false
  const cleanups: Array<() => void> = []
  editorBridge.onDoc = onDoc
  editorBridge.onImage = (file) => { void insertImage(file) }
  editorBridge.onLink = (url) => { void openLink(url) }
  window.addEventListener("keydown", onKey, true)
  cleanups.push(() => window.removeEventListener("keydown", onKey, true))
  const media = window.matchMedia("(prefers-color-scheme: dark)")
  const onMedia = () => {
    if (useWorkspace.getState().theme === "system") applyTheme("system")
  }
  media.addEventListener("change", onMedia)
  cleanups.push(() => media.removeEventListener("change", onMedia))
  const onLanguage = () => {
    if (useWorkspace.getState().locale === "system") {
      useWorkspace.getState().bumpLocale()
      applyDocumentLang()
    }
  }
  window.addEventListener("languagechange", onLanguage)
  cleanups.push(() => window.removeEventListener("languagechange", onLanguage))
  const timer = window.setInterval(() => {
    if (persistDirty) void queuePersistSession()
  }, 4000)
  cleanups.push(() => {
    window.clearInterval(timer)
    window.clearTimeout(persistTimer)
  })

  void api.onFilesChanged((paths) => { void onFilesChanged(paths) }).then((unlisten) => {
    if (cancelled) unlisten()
    else cleanups.push(unlisten)
  })
  void api.onCloseRequested((event) => {
    if (closing) return
    event.preventDefault()
    void (async () => {
      await flushAll()
      const unsaved = useWorkspace.getState().tabs.some((tab) => !tab.path && documents.isDirty(tab.id) && documents.get(tab.id)?.text.trim())
      if (unsaved) {
        const choice = await askDialog({
          title: t("quitTitle"),
          body: t("quitBody"),
          actions: [
            { id: "stay", label: t("cancel"), tone: "ghost" },
            { id: "quit", label: t("stillQuit"), tone: "danger" },
          ],
        })
        if (choice.action !== "quit") return
      }
      try {
        await flushPersistSession()
      } catch {
        /* Closing should still succeed if settings cannot be written. */
      }
      closing = true
      await api.destroyWindow()
    })()
  }).then((unlisten) => {
    if (cancelled) unlisten()
    else cleanups.push(unlisten)
  })

  void (async () => {
    try {
      const settings = await api.loadSettings()
      if (cancelled) return
      useWorkspace.getState().setTheme(settings.theme === "light" || settings.theme === "dark" ? settings.theme : "system")
      useWorkspace.getState().setLocale(
        settings.locale === "zh" || settings.locale === "en" ? settings.locale : "system",
      )
      useWorkspace.getState().setSidebarCollapsed(settings.sidebarCollapsed)
      useWorkspace.getState().setSidebarWidth(settings.sidebarWidth || 260)
      useWorkspace.getState().setToolbarVisible(!!settings.toolbarVisible)
      useWorkspace.getState().setFocusMode(!!settings.focusMode)
      useWorkspace.getState().setTypewriterMode(!!settings.typewriterMode)
      useWorkspace.getState().setAutoSave(!!settings.autoSave)
      useWorkspace.getState().setFontSize([16, 18, 19, 21, 24].includes(settings.fontSize) ? settings.fontSize : 19)
      useWorkspace.getState().setContentWidth(
        settings.contentWidth === "narrow" || settings.contentWidth === "wide" ? settings.contentWidth : "normal",
      )
      useWorkspace.getState().setInlineMath(settings.inlineMath !== false)
      useWorkspace.getState().setBlockMath(settings.blockMath !== false)
      useWorkspace.getState().setMermaidDiagrams(settings.mermaidDiagrams !== false)
      useWorkspace.getState().setPreferRelativeImages(settings.preferRelativeImages !== false)
      useWorkspace.getState().setImageDotSlash(!!settings.imageDotSlash)
      useWorkspace.getState().setDefaultLineEnding(
        settings.defaultLineEnding === "lf" || settings.defaultLineEnding === "crlf" ? settings.defaultLineEnding : "auto",
      )
      useWorkspace.getState().setOpenExportFolder(settings.openExportFolder !== false)
      useWorkspace.getState().setExportBareHtml(!!settings.exportBareHtml)
      useWorkspace.getState().setAutoPair(settings.autoPair !== false)
      useWorkspace.getState().setSmartPaste(settings.smartPaste !== false)
      useWorkspace.getState().setSplitPreview(!!settings.splitPreview)
      useWorkspace.getState().setCustomTheme(settings.customTheme !== false)
      useWorkspace.getState().setSidebarMode(
        settings.sidebarMode === "outline" || settings.sidebarMode === "search" ? settings.sidebarMode : "files",
      )
      useWorkspace.getState().setFilesView(settings.filesView === "list" ? "list" : "tree")
      useWorkspace.getState().setFileSort({
        foldersFirst: settings.foldersFirst !== false,
        key: settings.fileSortKey === "title" ? "title" : "name",
        reverse: !!settings.fileSortReverse,
      })
      useWorkspace.getState().setTabViews(settings.tabViews ?? {})
      useWorkspace.getState().setRecent(settings.recentRoots)
      applyTheme(useWorkspace.getState().theme)
      applyTypography()
      void applyCustomTheme(useWorkspace.getState().customTheme)
      syncWindowTitle()
      if (settings.lastRoot) {
        try {
          const root = await api.openKnownRoot(settings.lastRoot)
          if (cancelled) return
          await showRoot(root)
          for (const path of settings.openTabs) {
            try {
              const note = await api.readNote(path)
              if (!cancelled) openTabFromNote(path, note, false)
            } catch {
              /* Skip files that disappeared since the last session. */
            }
          }
          const match = useWorkspace.getState().tabs.find((tab) => tab.path && settings.activeTab && samePath(tab.path, settings.activeTab))
          useWorkspace.getState().setActive(match?.id ?? useWorkspace.getState().tabs[0]?.id ?? null)
        } catch {
          /* A missing recent folder still leaves the welcome screen usable. */
        }
      }
    } finally {
      if (!cancelled) useWorkspace.getState().setReady(true)
    }
  })()

  return () => {
    cancelled = true
    for (const cleanup of cleanups) cleanup()
  }
}

export async function setTheme(theme: ThemeChoice) {
  useWorkspace.getState().setTheme(theme)
  applyTheme(theme)
  void persistPreference()
}

export async function setLocale(locale: LocaleChoice) {
  useWorkspace.getState().setLocale(locale)
  applyDocumentLang()
  void persistPreference()
}

export async function setFontSize(size: number) {
  useWorkspace.getState().setFontSize(size)
  applyTypography(size, useWorkspace.getState().contentWidth)
  void persistPreference()
}

export async function setContentWidth(width: ContentWidth) {
  useWorkspace.getState().setContentWidth(width)
  applyTypography(useWorkspace.getState().fontSize, width)
  void persistPreference()
}

export async function setInlineMath(on: boolean) {
  useWorkspace.getState().setInlineMath(on)
  void persistPreference()
}

export async function setBlockMath(on: boolean) {
  useWorkspace.getState().setBlockMath(on)
  void persistPreference()
}

export async function setMermaidDiagrams(on: boolean) {
  useWorkspace.getState().setMermaidDiagrams(on)
  void persistPreference()
}

export async function setPreferRelativeImages(on: boolean) {
  useWorkspace.getState().setPreferRelativeImages(on)
  void persistPreference()
}

export async function setImageDotSlash(on: boolean) {
  useWorkspace.getState().setImageDotSlash(on)
  void persistPreference()
}

export async function setDefaultLineEnding(ending: LineEndingChoice) {
  useWorkspace.getState().setDefaultLineEnding(ending)
  void persistPreference()
}

export async function setOpenExportFolder(on: boolean) {
  useWorkspace.getState().setOpenExportFolder(on)
  void persistPreference()
}

export async function setExportBareHtml(on: boolean) {
  useWorkspace.getState().setExportBareHtml(on)
  void persistPreference()
}

export async function setAutoPair(on: boolean) {
  useWorkspace.getState().setAutoPair(on)
  editorBridge.current?.setBehavior(on, useWorkspace.getState().smartPaste)
  void persistPreference()
}

export async function setSmartPaste(on: boolean) {
  useWorkspace.getState().setSmartPaste(on)
  editorBridge.current?.setBehavior(useWorkspace.getState().autoPair, on)
  void persistPreference()
}

export async function setCustomTheme(on: boolean) {
  useWorkspace.getState().setCustomTheme(on)
  await applyCustomTheme(on)
  void persistPreference()
}

export async function openThemesFolder() {
  try {
    await api.openThemesFolder()
    if (useWorkspace.getState().customTheme) await applyCustomTheme(true)
  } catch (error) {
    toast(explain(error))
  }
}

export function openPalette(mode: "files" | "commands" = "files") {
  useWorkspace.getState().setPaletteOpen(true, mode)
}

export async function clearRecentRoots() {
  useWorkspace.getState().setRecent([])
  try {
    await api.clearRecentRoots()
  } catch {
    /* Local list is cleared even if disk write fails. */
  }
}

export async function persistPreference() {
  queuePersistSession()
}

export async function flushPreferences() {
  try {
    await flushPersistSession()
  } catch {
    /* Preference still applies locally when persistence fails. */
  }
}
