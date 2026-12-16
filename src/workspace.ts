import { useAiSession } from "./ai/session"
import { api, errorMessage, isLocaleChoice, type LineEnding, type NoteFile } from "./api"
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
  stepFontSize,
} from "./appearance"
import { documents } from "./docs"
import { editorBridge } from "./editor/bridge"
import { decodeFragment, parseOutline } from "./editor/outline"
import { buildExportDocument } from "./export/html"
import { workspaceRenderOptions } from "./export/markdown"
import { bindLocaleReader, explainError, t } from "./i18n"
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
import { selfWrites } from "./lib/selfWrite"
import { localImageTarget, noteImageEdits, relocateImages } from "./lib/noteResources"
import { DocumentWrites, DraftCheckpoints } from "./recovery"
import {
  clearRecentRoots,
  flushPreferences,
  openGlobalSearch,
  openPalette,
  openThemesFolder,
  persistPreference,
  setAutoPair,
  setBlockMath,
  setContentWidth,
  setAutoCheckUpdates,
  setCustomTheme,
  setDefaultLineEnding,
  setExportBareHtml,
  setFontSize,
  setEditorFont,
  setMonoFont,
  setLineHeight,
  setAutoSaveDelay,
  setSpellcheck,
  setImageDotSlash,
  setInlineMath,
  setLocale,
  setMermaidDiagrams,
  setOpenExportFolder,
  setPreferRelativeImages,
  setAiPanelOpen,
  setAiPanelWidth,
  setSidebarMode,
  setSmartPaste,
  setTheme,
  toggleAiPanel,
  toggleFilesView,
  toggleFocusMode,
  toggleReadOnlyMode,
  toggleSidebar,
  toggleSource,
  toggleSplitPreview,
  toggleToolbar,
  toggleTypewriterMode,
  updateFileSort,
} from "./prefs"
import {
  buildSessionPatch,
  clearSessionPersistTimer,
  configureSessionPersist,
  flushPersistSession,
  isSessionPersistDirty,
  queuePersistSession,
} from "./session"
import { askDialog, useWorkspace, type TreeNode } from "./store"

export {
  applyCustomTheme,
  applyDocumentLang,
  applyTheme,
  applyTypography,
  clearRecentRoots,
  flushPreferences,
  openGlobalSearch,
  openPalette,
  openThemesFolder,
  persistPreference,
  setAutoPair,
  setBlockMath,
  setContentWidth,
  setAutoCheckUpdates,
  setCustomTheme,
  setDefaultLineEnding,
  setExportBareHtml,
  setFontSize,
  setEditorFont,
  setMonoFont,
  setLineHeight,
  setAutoSaveDelay,
  setSpellcheck,
  setImageDotSlash,
  setInlineMath,
  setLocale,
  setMermaidDiagrams,
  setOpenExportFolder,
  setPreferRelativeImages,
  setAiPanelOpen,
  setAiPanelWidth,
  setSidebarMode,
  setSmartPaste,
  setTheme,
  toggleAiPanel,
  toggleFilesView,
  toggleFocusMode,
  toggleReadOnlyMode,
  toggleSidebar,
  toggleSource,
  toggleSplitPreview,
  toggleToolbar,
  toggleTypewriterMode,
  updateFileSort,
}

bindLocaleReader(() => useWorkspace.getState().locale)

const saveTimers = new Map<string, number>()
const documentWrites = new DocumentWrites()
const checkpoints = new DraftCheckpoints(id => {
  const doc = documents.get(id)
  const tab = useWorkspace.getState().tabs.find(item => item.id === id)
  return doc && tab && documents.isDirty(id)
    ? { text: doc.text, lineEnding: doc.lineEnding, sourcePath: tab.path ?? tab.recoveredFrom ?? null }
    : null
}, api.checkpointDraft, error => toast(`${t("recoveryFailed")}: ${explain(error)}`))
let statusClearTimer = 0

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
  return `note-${crypto.randomUUID()}`
}

export function platformEnding(): LineEnding {
  return typeof navigator !== "undefined" && /win/i.test(navigator.platform || navigator.userAgent) ? "crlf" : "lf"
}

export function defaultEnding(): LineEnding {
  const choice = useWorkspace.getState().defaultLineEnding
  if (choice === "lf" || choice === "crlf") return choice
  return platformEnding()
}

function isLikelyMissing(error: unknown) {
  const message = errorMessage(error).toLowerCase()
  return (
    message === "missing-folder" ||
    message === "missing" ||
    message.includes("os error 2") ||
    message.includes("not found") ||
    message.includes("cannot find the file") ||
    message.includes("no such file") ||
    message.includes("系统找不到")
  )
}

export function explain(error: unknown) {
  if (isLikelyMissing(error)) {
    const message = errorMessage(error).toLowerCase()
    if (message === "missing-folder") return t("missingFolder")
    return t("missingFile")
  }
  return explainError(errorMessage(error))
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

export async function refreshTree() {
  const root = useWorkspace.getState().root
  if (!root) return
  try {
    await reloadDirectory(root)
  } catch (error) {
    if (isLikelyMissing(error)) {
      await handleMissingRoot(root)
      return
    }
    throw error
  }
}

async function detachTabPath(id: string) {
  clearSaveTimer(id)
  useWorkspace.getState().setTabs(
    useWorkspace.getState().tabs.map((tab) => (tab.id === id ? { ...tab, path: null } : tab)),
  )
  useWorkspace.getState().setDirty(id, true)
  setSaveStatus(t("unsaved"))
  syncWindowTitle()
}

async function handleMissingTab(id: string) {
  if (!useWorkspace.getState().tabs.some((tab) => tab.id === id)) return
  clearSaveTimer(id)
  if (!documents.isDirty(id)) {
    dropTab(id)
    const tabs = useWorkspace.getState().tabs.filter((item) => item.id !== id)
    useWorkspace.getState().setTabs(tabs)
    if (useWorkspace.getState().activeId === id) {
      useWorkspace.getState().setActive(tabs[tabs.length - 1]?.id ?? null)
    }
    toast(t("missingFile"))
    syncWindowTitle()
    return
  }
  const choice = await askDialog({
    title: t("missingFileTitle"),
    body: t("missingFileBody"),
    dismissAction: "keep",
    actions: [
      { id: "keep", label: t("keepUntitled"), tone: "primary" },
      { id: "close", label: t("closeMissing"), tone: "danger" },
    ],
  })
  if (choice.action === "close") {
    dropTab(id)
    const tabs = useWorkspace.getState().tabs.filter((item) => item.id !== id)
    useWorkspace.getState().setTabs(tabs)
    if (useWorkspace.getState().activeId === id) {
      useWorkspace.getState().setActive(tabs[tabs.length - 1]?.id ?? null)
    }
    syncWindowTitle()
    return
  }
  await detachTabPath(id)
}

async function handleMissingRoot(root: string) {
  forgetRecentRoot(root)
  const doomed = useWorkspace
    .getState()
    .tabs.filter((tab) => tab.path && (samePath(tab.path, root) || pathStartsWith(tab.path, root)))
  for (const tab of doomed) {
    if (documents.isDirty(tab.id)) await detachTabPath(tab.id)
    else {
      dropTab(tab.id)
    }
  }
  const tabs = useWorkspace.getState().tabs.filter((tab) => !!documents.get(tab.id))
  useWorkspace.getState().setTabs(tabs)
  if (!tabs.some((tab) => tab.id === useWorkspace.getState().activeId)) {
    useWorkspace.getState().setActive(tabs[tabs.length - 1]?.id ?? null)
  }
  useWorkspace.getState().setRoot(null)
  useWorkspace.getState().setTree(null)
  useWorkspace.getState().setExpanded(root, false)
  toast(t("missingRootBody"))
  syncWindowTitle()
  void persistPreference()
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

function forgetRecentRoot(path: string) {
  const recent = useWorkspace.getState().recentRoots.filter((item) => !samePath(item, path))
  useWorkspace.getState().setRecent(recent)
  void persistPreference()
}


export async function openRecent(path: string) {
  try {
    const root = await api.openKnownRoot(path)
    await showRoot(root)
  } catch (error) {
    if (isLikelyMissing(error)) forgetRecentRoot(path)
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

/** Open a file handed over by the OS (Open With / double-click). */
export async function openExternalPath(path: string) {
  try {
    const opened = await api.openExternalNote(path, useWorkspace.getState().root)
    if (!useWorkspace.getState().root || opened.rootChanged) await showRoot(opened.root)
    openTabFromNote(opened.path, opened, true)
  } catch (error) {
    toast(explain(error))
  }
}

async function openExternalPaths(paths: string[]) {
  for (const path of paths) {
    await openExternalPath(path)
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

async function saveTab(id: string) {
  return documentWrites.run(id, () => writeTab(id))
}

async function writeTab(id: string) {
  const tab = useWorkspace.getState().tabs.find((item) => item.id === id)
  const doc = documents.get(id)
  if (!tab?.path || !doc || !documents.isDirty(id)) return
  const text = doc.text
  const path = tab.path
  const ending = doc.lineEnding
  setSaveStatus(t("saving"))
  try {
    await api.writeNote(path, text, ending)
    selfWrites.remember(path)
    if (useWorkspace.getState().tabs.find(item => item.id === id)?.path !== path) return
    documents.markSaved(id, text, ending)
    const dirty = documents.isDirty(id)
    useWorkspace.getState().setDirty(id, dirty)
    if (!dirty) {
      setSaveStatus(t("saved"), 2400)
      syncWindowTitle()
    } else if (useWorkspace.getState().autoSave) {
      scheduleSave(id)
    } else {
      setSaveStatus(t("unsaved"))
    }
  } catch (error) {
    setSaveStatus(t("unsaved"))
    if (isLikelyMissing(error)) {
      await handleMissingTab(id)
      return
    }
    throw error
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
      saveTimers.delete(id)
      void saveTab(id).catch((error) => {
        setSaveStatus(t("unsaved"))
        toast(explain(error))
      })
    }, normalizeDelay(useWorkspace.getState().autoSaveDelayMs)),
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
  clearSaveTimer(tab.id)
  try {
    await saveTab(tab.id)
  } catch (error) {
    toast(explain(error))
  }
}

export async function saveActiveAs() {
  const tab = activeTab()
  if (!tab) return false
  return documentWrites.run(tab.id, () => saveAs(tab.id))
}

function resourceError(error: unknown) {
  const [kind, reason, ...path] = errorMessage(error).split("\n")
  return kind === "image-resource"
    ? `${t("imageResourceFailed")}: ${path.join("\n")} (${explain(reason)})`
    : explain(error)
}

async function saveAs(id: string) {
  const tab = useWorkspace.getState().tabs.find((item) => item.id === id)
  const doc = documents.get(id)
  if (!tab || !doc) return false
  try {
    const { text, lineEnding } = doc
    const sourcePath = tab.path ?? tab.recoveredFrom ?? null
    const images = sourcePath ? noteImageEdits(text) : []
    const saved = await api.saveNoteAs(t("saveAs"), text, lineEnding, sourcePath ? baseName(sourcePath) : t("untitled"), useWorkspace.getState().root, sourcePath, images)
    if (!saved) return false
    selfWrites.remember(saved.path)
    const current = documents.get(id)
    if (!current) return true
    const names = new Map((saved.imagePaths ?? []).map((name, i) => [images[i].source, name]))
    const written = names.size ? relocateImages(text, images, names) : text
    const live = current.text === text ? written : names.size
      ? relocateImages(current.text, noteImageEdits(current.text), names) : current.text
    const state = useWorkspace.getState()
    state.setTabs(state.tabs.map(item => item.id === id ? { ...item, path: saved.path, recoveredFrom: undefined } : item))
    if (live !== current.text) {
      documents.setText(id, live)
      state.bumpDoc(id)
    }
    documents.markSaved(id, written, lineEnding)
    const dirty = documents.isDirty(id)
    state.setDirty(id, dirty)
    if (dirty) scheduleSave(id)
    else setSaveStatus(t("saved"), 2400)
    syncWindowTitle()
    await checkpoints.flush(id).catch(error => toast(`${t("recoveryFailed")}: ${explain(error)}`))
    try {
      if (!state.root || saved.rootChanged) await showRoot(saved.root)
      else await refreshTree()
    } catch (error) { toast(explain(error)) }
    return true
  } catch (error) {
    toast(resourceError(error))
    return false
  }
}

async function confirmCloseDirty(id: string): Promise<boolean> {
  await documentWrites.settle(id)
  if (!documents.isDirty(id)) return true
  const tab = useWorkspace.getState().tabs.find((item) => item.id === id)
  if (!tab) return true
  clearSaveTimer(id)
  const { text, lineEnding } = documents.get(id)!
  const choice = await askDialog({
    title: t("save"),
    body: (tab.path ?? tab.recoveredFrom ?? t("untitled")) + "\n" + t("unsavedConfirmBody"),
    actions: [
      { id: "save", label: t("save"), tone: "primary" },
      { id: "discard", label: t("discard"), tone: "secondary" },
      { id: "cancel", label: t("cancel"), tone: "ghost" },
    ],
  })
  if (choice.action === "cancel") return false
  if (choice.action === "discard") {
    const current = documents.get(id)
    return current?.text === text && current.lineEnding === lineEnding
  }
  if (!tab.path) {
    const saved = await documentWrites.run(id, () => saveAs(id))
    return saved && !documents.isDirty(id)
  }
  try {
    await saveTab(id)
    return !documents.isDirty(id)
  } catch (error) {
    toast(explain(error))
    return false
  }
}

function dropTab(id: string) {
  clearSaveTimer(id)
  documents.remove(id)
  editorBridge.current?.forget(id)
}

export async function closeTab(id: string) {
  if (!(await confirmCloseDirty(id))) {
    resumeAutoSave(id)
    return false
  }
  dropTab(id)
  const tabs = useWorkspace.getState().tabs.filter((item) => item.id !== id)
  useWorkspace.getState().setTabs(tabs)
  if (useWorkspace.getState().activeId === id) {
    useWorkspace.getState().setActive(tabs[tabs.length - 1]?.id ?? null)
  }
  syncWindowTitle()
  await checkpoints.flush(id).catch(error => toast(`${t("recoveryFailed")}: ${explain(error)}`))
  return true
}

export async function closeOtherTabs(id: string) {
  for (const tab of [...useWorkspace.getState().tabs]) {
    if (tab.id === id) continue
    if (!(await closeTab(tab.id))) break
  }
}

export async function closeTabsToRight(id: string) {
  const index = useWorkspace.getState().tabs.findIndex((tab) => tab.id === id)
  if (index < 0) return
  for (const tab of [...useWorkspace.getState().tabs].slice(index + 1)) {
    if (!(await closeTab(tab.id))) break
  }
}

export async function closeSavedTabs() {
  for (const tab of [...useWorkspace.getState().tabs]) {
    if (documents.isDirty(tab.id)) continue
    if (!(await closeTab(tab.id))) break
  }
}

export async function closeAllTabs() {
  for (const tab of [...useWorkspace.getState().tabs]) {
    if (!(await closeTab(tab.id))) break
  }
}

export async function activateTab(id: string) {
  if (useWorkspace.getState().activeId === id) return
  // Persist the leaving tab's viewport before React swaps the editor document.
  useWorkspace.getState().setTabViews(captureActiveView())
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
    selfWrites.remember(created)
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
    dismissAction: "ok",
    actions: [{ id: "ok", label: t("confirm"), tone: "primary" }],
  })
}

export async function exportActive() {
  const tab = activeTab()
  const doc = tab ? documents.get(tab.id) : undefined
  if (!tab || !doc) return
  const title = noteTitle(tab.path ?? tab.recoveredFrom ?? null, t("untitled"))
  try {
    const built = await buildExportDocument({
      markdown: doc.text,
      title,
      bare: useWorkspace.getState().exportBareHtml,
      ...workspaceRenderOptions(),
      resolveImage: async (src) => {
        const target = localImageTarget(src, false)
        if (!target) return { src }
        return { src, suffix: target.suffix, copy: { source: target.source, fileName: baseName(target.source) } }
      },
    })
    const destination = await api.exportHtml(t("exportHtml"), built.html, `${title}.html`, tab.path ?? tab.recoveredFrom ?? null, built.images)
    if (destination) {
      toast(t("exportDone"))
      if (useWorkspace.getState().openExportFolder) await reveal(destination)
    }
  } catch (error) {
    toast(resourceError(error))
  }
}

export function cycleLineEnding() {
  if (useWorkspace.getState().readOnlyMode) return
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
  if (useWorkspace.getState().readOnlyMode) return
  const tab = activeTab()
  if (!tab?.path) {
    toast(t("saveBeforeImage"))
    return
  }
  try {
    const view = editorBridge.current?.view
    const original = view?.state.doc
    const canInsert = () => view && view === editorBridge.current?.view && !view.state.readOnly &&
      view.state.doc === original && !useWorkspace.getState().readOnlyMode &&
      activeTab()?.id === tab.id && activeTab()?.path === tab.path
    if (!canInsert()) return
    const bytes = new Uint8Array(await file.arrayBuffer())
    if (!canInsert()) return
    const relative = await api.writeImage(tab.path, bytesToBase64(bytes), extensionForMime(file.type))
    const state = useWorkspace.getState()
    if (!canInsert()) return
    const src = formatImageSrc(relative, tab.path, {
      preferRelative: state.preferRelativeImages,
      dotSlash: state.imageDotSlash,
    })
    editorBridge.current?.insert(`![](${src})`)
  } catch (error) {
    toast(explain(error))
  }
}

let linkRequest = 0

export async function openLink(rawUrl: string, sourceId = useWorkspace.getState().activeId) {
  const request = ++linkRequest
  const url = rawUrl.trim().replace(/^<|>$/g, "")
  try {
    if (/^(https?:|mailto:)/i.test(url)) {
      await api.openExternal(url)
      return
    }
    const state = useWorkspace.getState()
    const tab = state.tabs.find((item) => item.id === sourceId)
    if (!tab || state.activeId !== sourceId) return
    const hash = url.indexOf("#")
    const path = hash < 0 ? url : url.slice(0, hash)
    const fragment = hash < 0 ? "" : decodeFragment(url.slice(hash + 1))
    let id = tab.id
    if (path) {
      const sourcePath = tab.path ?? tab.recoveredFrom
      if (!sourcePath) return
      const absolute = resolveNoteUrl(parentDir(sourcePath), path)
      if (!absolute || !/\.(md|markdown)$/i.test(absolute)) return
      const existing = state.tabs.find((item) => item.path && samePath(item.path, absolute))
      if (existing) {
        id = existing.id
        void activateTab(id)
      } else {
        const note = await api.readNote(absolute)
        if (linkRequest !== request || useWorkspace.getState().activeId !== sourceId) return
        id = openTabFromNote(absolute, note, true)
      }
    }
    const doc = documents.get(id)
    if (!doc || !fragment) return
    const heading = parseOutline(doc.text).headings.find(({ slug }) => slug === fragment)
    if (!heading) return
    documents.setCursor(id, heading.line, heading.pos)
    editorBridge.current?.scrollToDocument(id, heading.pos)
    return { id, slug: heading.slug }
  } catch (error) {
    toast(explain(error))
  }
}

function onDoc(id: string, text: string, line: number, docChanged: boolean) {
  const head = editorBridge.current?.view?.state.selection.main.head ?? 0
  documents.setCursor(id, line, head)
  if (!docChanged) return
  const doc = documents.get(id)
  if (!doc || doc.text === text) return
  documents.setText(id, text)
  const dirty = documents.isDirty(id)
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

export async function onFilesChanged(paths: string[]) {
  const external = selfWrites.filterExternal(paths)
  if (!external.length) return

  const root = useWorkspace.getState().root
  if (root && external.some((path) => pathStartsWith(path, root) || samePath(parentDir(path), root))) {
    try {
      await refreshTree()
    } catch {
      /* The tree can be refreshed on the next explicit action. */
    }
  }

  const affected = new Map<string, string>()
  for (const path of external) {
    for (const tab of useWorkspace.getState().tabs) {
      if (!tab.path) continue
      if (samePath(tab.path, path) || pathStartsWith(tab.path, path)) {
        affected.set(tab.id, tab.path)
      }
    }
  }

  for (const id of affected.keys()) {
    const tab = useWorkspace.getState().tabs.find((item) => item.id === id)
    if (!tab?.path) continue
    let note: NoteFile
    try {
      note = await api.readNote(tab.path)
    } catch (error) {
      if (isLikelyMissing(error)) await handleMissingTab(id)
      continue
    }
    const doc = documents.get(tab.id)
    if (!doc || note.text === doc.text) continue
    if (documents.isDirty(tab.id)) {
      clearSaveTimer(tab.id)
      const choice = await askDialog({
        title: t("conflictTitle"),
        body: t("conflictBody"),
        dismissAction: "keep",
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

let lastWindowTitle = ""

/** Set the OS title only when the visible label actually changes. */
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

function onKey(event: KeyboardEvent) {
  if (event.isComposing || event.keyCode === 229) return
  const state = useWorkspace.getState()
  // This is a window capture listener, so modal controls cannot stop it
  // themselves. Let the active modal own both Escape and its input shortcuts.
  if (state.dialog || state.shortcutsOpen || state.settingsOpen || state.paletteOpen) return
  if (event.key === "Escape") {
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
  if (key === "c" && event.shiftKey) {
    event.preventDefault()
    editorBridge.current?.copyAsMarkdown()
    return
  }
  if (useWorkspace.getState().readOnlyMode) return
  if (key === "v" && event.shiftKey) {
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

function resumeAutoSave(id: string) {
  const state = useWorkspace.getState()
  if (state.autoSave && state.tabs.some(tab => tab.id === id && tab.path) && documents.isDirty(id)) scheduleSave(id)
}

async function saveBeforeExit(id: string): Promise<boolean> {
  for (;;) {
    const tab = useWorkspace.getState().tabs.find(item => item.id === id)
    if (!tab || !documents.isDirty(id)) return true
    if (!tab.path) return documentWrites.run(id, () => saveAs(id))
    try {
      await saveTab(id)
      return true
    } catch (error) {
      const choice = await askDialog({
        title: t("saveFailed"),
        body: tab.path + "\n" + explain(error),
        actions: [
          { id: "cancel", label: t("cancel"), tone: "ghost" },
          { id: "as", label: t("saveAs"), tone: "secondary" },
          { id: "retry", label: t("retrySave"), tone: "primary" },
        ],
      })
      if (choice.action === "retry") continue
      return choice.action === "as" && documentWrites.run(id, () => saveAs(id))
    }
  }
}

export async function prepareToQuit(): Promise<boolean> {
  let ready = false
  try {
    for (;;) {
      const tabs = useWorkspace.getState().tabs
      for (const { id } of tabs) clearSaveTimer(id)
      await Promise.all(tabs.map(({ id }) => documentWrites.settle(id)))
      const dirtyTabs = () => useWorkspace.getState().tabs.filter(tab => documents.isDirty(tab.id))
      const dirty = dirtyTabs()
      const snapshots = new Map(dirty.map(tab => {
        const { text, lineEnding } = documents.get(tab.id)!
        return [tab.id, { text, lineEnding, path: tab.path }] as const
      }))
      const unchanged = () => dirtyTabs().every(tab => {
        const snapshot = snapshots.get(tab.id)
        const doc = documents.get(tab.id)
        return snapshot && doc && snapshot.path === tab.path && snapshot.text === doc.text && snapshot.lineEnding === doc.lineEnding
      })
      let discard = false
      if (dirty.length) {
        const drafts = dirty.every(tab => !tab.path)
        const names = dirty.map(tab => tab.path ?? ((tab.recoveredFrom ?? t("untitled")) + " · " +
          snapshots.get(tab.id)!.text.trim().split("\n", 1)[0].slice(0, 48)))
        const choice = await askDialog({
          title: t("quitTitle"),
          body: (drafts ? t("quitDraftBody") : t("unsavedConfirmBody")) + "\n\n" + names.join("\n"),
          actions: [
            { id: "cancel", label: t("cancel"), tone: "ghost" },
            { id: "discard", label: dirty.length > 1 ? t("discardAll") : t("discard"), tone: "danger" },
            ...(drafts ? [{ id: "keep", label: t("keepDraftAndQuit"), tone: "secondary" as const }] : []),
            { id: "save", label: dirty.length > 1 ? t("saveAll") : t("save"), tone: "primary" },
          ],
        })
        if (choice.action === "cancel") return false
        if (!unchanged()) continue
        if (choice.action === "save") {
          for (const { id } of dirty) {
            if (!unchanged()) break
            if (!(await saveBeforeExit(id))) return false
          }
          continue
        }
        discard = choice.action === "discard"
        if (!discard && choice.action !== "keep") return false
      }
      await flushPersistSession()
      if (!unchanged()) continue
      try {
        for (const id of snapshots.keys()) checkpoints.changed(id)
        await checkpoints.flushPending(discard ? new Set(snapshots.keys()) : undefined)
      } catch (error) {
        toast(t("recoveryFailed") + ": " + explain(error))
        return false
      }
      if (unchanged()) {
        ready = true
        return true
      }
    }
  } finally {
    if (!ready) resumeAfterCancelledQuit()
  }
}

function resumeAfterCancelledQuit() {
  for (const { id } of useWorkspace.getState().tabs) {
    if (documents.isDirty(id)) {
      checkpoints.changed(id)
      resumeAutoSave(id)
    }
  }
}

async function restoreDrafts(cancelled: () => boolean) {
  try {
    const entries = await api.recoverDrafts()
    if (cancelled()) return
    for (const { id, text, lineEnding, sourcePath } of entries) {
      if (documents.get(id)) continue
      checkpoints.restored(id)
      const disk = sourcePath && useWorkspace.getState().tabs.find(tab => tab.path && samePath(tab.path, sourcePath))
      const original = disk ? documents.get(disk.id) : null
      if (original?.savedText === text && original.savedLineEnding === lineEnding) {
        // A crash between saving the note and retiring its checkpoint.
        checkpoints.changed(id)
        continue
      }
      documents.create(id, text, lineEnding, true)
      const state = useWorkspace.getState()
      state.setTabs([...state.tabs, { id, path: null, recoveredFrom: sourcePath, lineEnding, sourceMode: false }])
      state.setDirty(id, true)
      state.setActive(id)
    }
  } catch (error) {
    if (!cancelled()) toast(`${t("recoveryFailed")}: ${explain(error)}`)
  }
}

export function startWorkspace() {
  let cancelled = false
  let closing = false
  const cleanups: Array<() => void> = []
  cleanups.push(documents.onContentChange(id => checkpoints.changed(id)))

  configureSessionPersist(() => {
    const tabViews = captureActiveView()
    useWorkspace.getState().setTabViews(tabViews)
    return buildSessionPatch(useWorkspace.getState(), tabViews)
  })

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
    if (isSessionPersistDirty()) queuePersistSession()
  }, 4000)
  cleanups.push(() => {
    window.clearInterval(timer)
    clearSessionPersistTimer()
  })

  void api.onFilesChanged((paths) => { void onFilesChanged(paths) }).then((unlisten) => {
    if (cancelled) unlisten()
    else cleanups.push(unlisten)
  })
  void api.onOpenFiles((paths) => {
    if (cancelled || !paths.length || !useWorkspace.getState().ready) return
    void openExternalPaths(paths)
  }).then((unlisten) => {
    if (cancelled) unlisten()
    else cleanups.push(unlisten)
  })
  void api.onCloseRequested((event) => {
    event.preventDefault()
    if (closing || !useWorkspace.getState().ready || useWorkspace.getState().dialog) return
    closing = true
    void (async () => {
      try {
        if (await prepareToQuit()) await api.destroyWindow()
      } catch (error) {
        resumeAfterCancelledQuit()
        toast(explain(error))
      } finally {
        closing = false
      }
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
      useWorkspace.getState().setLocale(isLocaleChoice(settings.locale) ? settings.locale : "system")
      useWorkspace.getState().setSidebarCollapsed(settings.sidebarCollapsed)
      useWorkspace.getState().setSidebarWidth(settings.sidebarWidth || 260)
      useWorkspace.getState().setToolbarVisible(!!settings.toolbarVisible)
      useWorkspace.getState().setFocusMode(!!settings.focusMode)
      useWorkspace.getState().setTypewriterMode(!!settings.typewriterMode)
      useWorkspace.getState().setReadOnlyMode(!!settings.readOnlyMode)
      useWorkspace.getState().setAutoSave(!!settings.autoSave)
      useWorkspace.getState().setAutoSaveDelayMs(normalizeDelay(settings.autoSaveDelayMs))
      useWorkspace.getState().setFontSize(clampFontSize(settings.fontSize))
      useWorkspace.getState().setEditorFont(normalizeEditorFont(settings.editorFont))
      useWorkspace.getState().setMonoFont(normalizeMonoFont(settings.monoFont))
      useWorkspace.getState().setLineHeight(normalizeLineHeight(settings.lineHeight))
      useWorkspace.getState().setSpellcheck(!!settings.spellcheck)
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
      useWorkspace.setState({ showBackToTop: settings.showBackToTop !== false })
      useWorkspace.getState().setSplitPreview(!!settings.splitPreview)
      useWorkspace.getState().setCustomTheme(settings.customTheme !== false)
      useWorkspace.getState().setAutoCheckUpdates(settings.autoCheckUpdates !== false)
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
      useWorkspace.getState().setAiPanelOpen(!!settings.aiPanelOpen)
      useWorkspace.getState().setAiPanelWidth(settings.aiPanelWidth || 360)
      useWorkspace.getState().setRecent(settings.recentRoots)
      applyTheme(useWorkspace.getState().theme)
      void useAiSession.getState().loadConfig().catch(() => undefined)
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
      if (!cancelled) await restoreDrafts(() => cancelled)
      if (!cancelled) useWorkspace.getState().setReady(true)
      if (!cancelled) {
        void api.takePendingOpenFiles().then((paths) => {
          if (!cancelled && paths.length) void openExternalPaths(paths)
        })
      }
      if (!cancelled && useWorkspace.getState().autoCheckUpdates) {
        void import("./update").then(({ checkForUpdates }) => checkForUpdates({ silent: true }))
      }
    }
  })()

  return () => {
    cancelled = true
    for (const cleanup of cleanups) cleanup()
  }
}

