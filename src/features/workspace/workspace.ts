import { explain, isLikelyMissing } from "./fileErrors"
export { explain }
import { trackNavigation } from "./navigation"
import { retargetFavorites } from "./favorites"
import { references, indexNotes, invalidateIndex, updatedLinks } from "../knowledge/knowledge"
export { collectMarkdownFiles } from "../knowledge/knowledge"
import { restorePalettes } from "../../themes"
import { GUIDE_ID, guideContent } from "../../app/guide"
import { searchRanges } from "../../shared/lib/search"
import { handleWorkspaceKey } from "./workspaceKeys"
import { restoreOpenTabs } from "./restoreOpenTabs"
import { captureQuitPlan } from "./quitPlan"
import { checkForUpdates } from "../../app/update"
import { useAiSession } from "../ai/session"
import { api, errorMessage, isLocaleChoice, type LineEnding, type NoteFile } from "../../shared/api"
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
} from "../settings/appearance"
import { documents, type Doc } from "../../shared/docs"
import { editorBridge, flushCell } from "../editor/bridge"
import { decodeFragment, parseOutline } from "../editor/outline"
import { bindLocaleReader, languageChoices, loadPacks, t } from "../../shared/i18n"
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
} from "../../shared/lib/paths"
import { selfWrites } from "../../shared/lib/selfWrite"
import { localImageTarget, noteImageEdits, relocateImages } from "../../shared/lib/noteResources"
import { DocumentWrites, DraftCheckpoints } from "./recovery"
import {
  clearRecentRoots,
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
} from "../settings/prefs"
import {
  buildSessionPatch,
  stopSessionPersist,
  configureSessionPersist,
  flushPersistSession,
} from "./session"
import { setEncodingPriority } from "../../shared/api"
import { encodingIds, encodingLabel, legacy, type TextEncoding, isImage, isViewer, isPlain } from "../../shared/textFiles"
import { activeReadOnly, askDialog, useWorkspace, type TreeNode } from "./store"

export {
  applyCustomTheme,
  applyDocumentLang,
  applyTheme,
  applyTypography,
  clearRecentRoots,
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
const pausedSaves = new Set<string>()
const documentWrites = new DocumentWrites()
const checkpoints = new DraftCheckpoints(id => {
  const doc = documents.get(id)
  const tab = useWorkspace.getState().tabs.find(item => item.id === id)
  return doc && tab && !isViewer(tab.path) && documents.isDirty(id)
    ? { text: doc.text, encoding: tab.encoding, lineEnding: doc.lineEnding, sourcePath: tab.path ?? tab.recoveredFrom ?? null }
    : null
}, api.checkpointDraft, error => toast(`${t("recoveryFailed")}: ${explain(error)}`))
let statusClearTimer = 0

function setSaveStatus(message: string, clearAfterMs = 0, id = useWorkspace.getState().activeId) {
  if (id !== useWorkspace.getState().activeId) return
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
  pausedSaves.delete(id)
  clearSaveTimer(id)
  useWorkspace.getState().setTabs(
    useWorkspace.getState().tabs.map((tab) => (tab.id === id ? { ...tab, recoveredFrom: tab.path, path: null } : tab)),
  )
  useWorkspace.getState().setDirty(id, true)
  checkpoints.changed(id)
  setSaveStatus(t("unsaved"), 0, id)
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

export async function revealInTree(path: string, cancelled: () => boolean) {
  const { tree, filesView, root } = useWorkspace.getState()
  if (filesView !== "tree" || !tree || !root || !pathStartsWith(path, root)) return
  let children = tree.children
  try {
    while (children && !cancelled()) {
      const dir: TreeNode | undefined = children.find(child => child.isDir && pathStartsWith(path, child.path))
      if (!dir) return
      children = dir.children ?? (await api.listDir(dir.path)).map(toNode)
      if (cancelled() || root !== useWorkspace.getState().root) return
      if (!dir.children) useWorkspace.getState().updateChildren(dir.path, children)
      if (!useWorkspace.getState().expanded[dir.path]) useWorkspace.getState().setExpanded(dir.path, true)
    }
  } catch {
    // A missing folder should not interrupt a switch to an already open tab.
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
  useWorkspace.getState().setTabs([...useWorkspace.getState().tabs, { id, path, encoding: note.encoding, lineEnding: note.lineEnding, sourceMode: false }])
  if (focus) {
    useWorkspace.getState().setActive(id)
    syncWindowTitle()
  }
  return id
}

export function openGuide() {
  const state = useWorkspace.getState()
  if (!state.tabs.some(tab => tab.id === GUIDE_ID)) {
    documents.create(GUIDE_ID, guideContent(t("markdownGuide")).text, "lf")
    state.setTabs([...state.tabs, { id: GUIDE_ID, path: null, lineEnding: "lf", sourceMode: false }])
  }
  if (state.activeId === GUIDE_ID) editorBridge.current?.view?.focus()
  else void activateTab(GUIDE_ID)
}

export function refreshGuide() {
  const doc = documents.get(GUIDE_ID)
  if (!doc) return
  const { text } = guideContent(t("markdownGuide"))
  if (doc.text === text) return
  documents.replace(GUIDE_ID, text, "lf", true)
  useWorkspace.getState().bumpDoc(GUIDE_ID)
  syncWindowTitle()
}

export function createPractice() {
  if (useWorkspace.getState().readOnlyMode) return toast(t("guideReadOnly"))
  newUntitled()
  const id = useWorkspace.getState().activeId!
  documents.setText(id, guideContent(t("markdownGuide")).practice)
  useWorkspace.getState().setDirty(id, true)
  syncWindowTitle()
}

export function restoreVersion(text: string) {
  newUntitled()
  const state = useWorkspace.getState()
  const id = state.activeId!
  documents.setText(id, text)
  state.bumpDoc(id)
  state.setDirty(id, documents.isDirty(id))
  syncWindowTitle()
}

export function newUntitled() {
  const id = nextId()
  const lineEnding = defaultEnding()
  documents.create(id, "", lineEnding)
  useWorkspace.getState().setTabs([...useWorkspace.getState().tabs, { id, path: null, encoding: useWorkspace.getState().newEncoding, lineEnding, sourceMode: false }])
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

async function confirmText(note: NoteFile) {
  if (!note.large && !legacy(note.encoding)) return true
  const body = [note.large && t("largeText"), legacy(note.encoding) && t("decodePrompt").replace("{encoding}", encodingLabel(note.encoding)),
    legacy(note.encoding) && note.text.slice(0, 240)].filter(Boolean).join("\n")
  const choice = await askDialog({ title: t("openFile"), body, actions: [
    { id: "cancel", label: t("cancel"), tone: "ghost" },
    { id: "ok", label: t("confirm"), tone: "primary" },
  ] })
  return choice.action === "ok"
}

export async function openFile() {
  try {
    const opened = await api.pickMarkdownFile(t("openFile"), useWorkspace.getState().root)
    if (!opened || !await confirmText(opened)) return
    if (!isViewer(opened.path) && (!useWorkspace.getState().root || opened.rootChanged)) await showRoot(opened.root)
    openTabFromNote(opened.path, opened, true)
  } catch (error) {
    toast(explain(error))
  }
}

/** Open a file handed over by the OS (Open With / double-click). */
export async function openDroppedItems() {
  try {
    const target = activeTab()?.id
    const { folder, notes, skipped, images = [] } = await api.takeDrop()
    for (const image of images) {
      if (target !== activeTab()?.id) break
      await insertImage(image)
    }
    if (folder) await showRoot(folder)
    if (skipped) toast(t("dropSkipped"))
    for (const path of notes) await openExternalPath(path, Boolean(folder))
  } catch (error) {
    toast(errorMessage(error) === "multiple-folders" ? t("dropOneFolder") : explain(error))
  }
}

export async function openExternalPath(path: string, keepRoot = false) {
  if (isImage(path)) return openPath(path)
  try {
    const opened = await api.openExternalNote(path, useWorkspace.getState().root)
    if (!await confirmText(opened)) return
    if (!isViewer(opened.path) && (!useWorkspace.getState().root || (opened.rootChanged && !keepRoot))) await showRoot(opened.root)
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
  if (existing) {
    await activateTab(existing.id)
    return
  }
  try {
    if (isImage(path)) {
      await flushCell()
      openTabFromNote(path, { text: "", lineEnding: "lf" }, true)
      return
    }
    const note = await api.readNote(path)
    if (!await confirmText(note)) return
    openTabFromNote(path, note, true)
  } catch (error) {
    toast(explain(error))
  }
}

export function openPathAtLine(path: string, line: number, query = "", sensitive = false, column?: number) {
  return openAtPosition(path, text => {
    const lines = text.split("\n")
    const target = Math.max(1, Math.min(line, lines.length))
    let pos = 0
    for (let index = 1; index < target; index += 1) pos += lines[index - 1].length + 1
    if (column !== undefined) return pos + Math.min(column, lines[target - 1].length)
    return pos + (searchRanges(lines[target - 1], query, sensitive)[0]?.from ?? 0)
  })
}

export function openBacklink(path: string, target: string) {
  // Resolve against the live buffer: an unsaved edit can shift a cached link.
  return openAtPosition(path, text => references(text, path).find(link => samePath(link.target, target))?.from)
}

async function openAtPosition(path: string, locate: (text: string) => number | undefined) {
  try {
    const tab = useWorkspace.getState().tabs.find(item => item.path && samePath(item.path, path))
    const note = tab ? null : await api.readNote(path)
    if (note && !await confirmText(note)) return
    const id = tab?.id ?? openTabFromNote(path, note!, true)
    if (tab) await activateTab(id)
    const doc = documents.get(id)
    if (!doc || useWorkspace.getState().activeId !== id) return
    const pos = locate(doc.text)
    if (pos === undefined) return
    documents.setCursor(id, doc.text.slice(0, pos).split("\n").length, pos)
    editorBridge.current?.scrollToDocument(id, pos)
  } catch (error) {
    toast(explain(error))
  }
}

// Keep the observed disk revision recoverable if the user chose their own draft.
const protectExternal = new WeakSet<Doc>()

async function saveTab(id: string) {
  return documentWrites.run(id, () => writeTab(id))
}

async function writeTab(id: string, target?: TextEncoding) {
  const tab = useWorkspace.getState().tabs.find((item) => item.id === id)
  const doc = documents.get(id)
  if (!tab?.path || isViewer(tab.path) || !doc || (!target && !documents.isDirty(id))) return
  const text = doc.text
  const path = tab.path
  const ending = doc.lineEnding
  setSaveStatus(t("saving"), 0, id)
  try {
    const expected = doc.savedText
    let skip = false
    while (true) {
      try {
        if (target) {
          await api.writeNote(path, text, ending, expected, skip, true, target, tab.encoding ?? "utf8")
          protectExternal.delete(doc)
          const state = useWorkspace.getState()
          state.setTabs(state.tabs.map(item => item.id === id && item.path === path ? { ...item, encoding: target } : item))
        } else if (tab.encoding) {
          await api.writeNote(path, text, ending, expected, skip, protectExternal.has(doc), tab.encoding)
          protectExternal.delete(doc)
        } else if (protectExternal.has(doc)) {
          await api.writeNote(path, text, ending, expected, skip, true)
          protectExternal.delete(doc)
        } else {
          await api.writeNote(path, text, ending, expected, skip)
        }
        break
      } catch (reason) {
        if (!target && errorMessage(reason) === "gbk-unrepresentable") {
          pausedSaves.add(id)
          clearSaveTimer(id)
          await checkpoints.flush(id)
          throw reason
        }
        if (errorMessage(reason) !== "snapshot-failed") throw reason
        clearSaveTimer(id)
        pausedSaves.add(id)
        const { action } = await askDialog({
          title: "历史快照失败 / Snapshot failed",
          body: path,
          actions: [
            { id: "cancel", label: t("cancel"), tone: "ghost" },
            { id: "as", label: t("saveAs"), tone: "secondary" },
            { id: "skip", label: "仅跳过一次 / Skip once", tone: "secondary" },
            { id: "retry", label: "重试 / Retry", tone: "primary" },
          ],
        })
        if (action === "as" && await saveAs(id)) return
        if (action !== "retry" && action !== "skip") throw reason
        if (documents.get(id)?.text !== text || useWorkspace.getState().tabs.find(tab => tab.id === id)?.path !== path) throw reason
        skip = action === "skip"
      }
    }
    pausedSaves.delete(id)
    selfWrites.remember(path)
    if (useWorkspace.getState().tabs.find(item => item.id === id)?.path !== path) return
    invalidateIndex([path])
    documents.markSaved(id, text, ending)
    const dirty = documents.isDirty(id)
    useWorkspace.getState().setDirty(id, dirty)
    if (!dirty) {
      setSaveStatus(t("saved"), 2400, id)
      syncWindowTitle()
    } else if (useWorkspace.getState().autoSave) {
      scheduleSave(id)
    } else {
      setSaveStatus(t("unsaved"), 0, id)
    }
  } catch (error) {
    setSaveStatus(t("unsaved"), 0, id)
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
  if (pausedSaves.has(id) || !useWorkspace.getState().autoSave) {
    clearSaveTimer(id)
    setSaveStatus(t("unsaved"), 0, id)
    return
  }
  clearSaveTimer(id)
  setSaveStatus(t("unsaved"), 0, id)
  saveTimers.set(
    id,
    window.setTimeout(() => {
      saveTimers.delete(id)
      void saveTab(id).catch((error) => {
        setSaveStatus(t("unsaved"), 0, id)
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
  if (!tab || isViewer(tab.path) || tab.id === GUIDE_ID) return
  await flushCell(tab.id)
  if (!tab.path) {
    await saveActiveAs()
    return
  }
  clearSaveTimer(tab.id)
  try {
    await saveTab(tab.id)
  } catch (error) {
    if (errorMessage(error) === "gbk-unrepresentable") {
      const result = await askDialog({ title: t("saveAs"), body: t("gbkSave"), actions: [
        { id: "cancel", label: t("cancel"), tone: "ghost" },
        { id: "as", label: t("saveAs") + " UTF-8", tone: "primary" },
      ] })
      if (result.action === "as") await documentWrites.run(tab.id, () => saveAs(tab.id, "utf8"))
      return
    }
    toast(explain(error))
  }
}

export async function changeEncoding(target: TextEncoding, reopen: boolean) {
  const tab = activeTab()
  if (!tab || tab.id === GUIDE_ID || (!reopen && activeReadOnly(useWorkspace.getState()))) return
  const { id, path } = tab
  try {
    await flushCell(id)
    await documentWrites.run(id, async () => {
      const doc = documents.get(id)
      const current = () => activeTab()?.id === id && activeTab()?.path === path && documents.get(id) === doc
      if (!doc || !current()) return
      if (reopen) {
        if (!path) return
        if (documents.isDirty(id)) return toast(t("saveFirst"))
        const note = await api.readNote(path, target)
        const result = await askDialog({ title: t("reopenEncoding") + " · " + encodingLabel(target),
          body: note.text.slice(0, 360), actions: [
            { id: "cancel", label: t("cancel"), tone: "ghost" },
            { id: "ok", label: t("confirm"), tone: "primary" },
          ] })
        if (!current() || result.action !== "ok" || documents.isDirty(id)) return
        documents.replace(id, note.text, note.lineEnding, true)
        const state = useWorkspace.getState()
        state.setTabs(state.tabs.map(item => item.id === id ? { ...item, encoding: target, lineEnding: note.lineEnding } : item))
        editorBridge.current?.forget(id)
        state.bumpDoc(id)
        invalidateIndex([path])
      } else {
        const answer = await askDialog({ title: t("convertEncoding"), body: [path, encodingLabel(tab.encoding) + " → " + encodingLabel(target)].filter(Boolean).join("\n"),
          actions: [{ id: "cancel", label: t("cancel"), tone: "ghost" }, { id: "ok", label: t("save"), tone: "primary" }] })
        if (answer.action !== "ok" || !current() || activeReadOnly(useWorkspace.getState())) return
        if (!path) await saveAs(id, target)
        else await writeTab(id, target)
      }
    })
  } catch (error) { toast(explain(error)) }
}

export async function saveActiveAs() {
  const tab = activeTab()
  if (!tab || isViewer(tab.path) || tab.id === GUIDE_ID) return false
  await flushCell(tab.id)
  return documentWrites.run(tab.id, () => saveAs(tab.id))
}

function resourceError(error: unknown) {
  const [kind, reason, ...path] = errorMessage(error).split("\n")
  return kind === "image-resource"
    ? `${t("imageResourceFailed")}: ${path.join("\n")} (${explain(reason)})`
    : explain(error)
}

async function saveAs(id: string, target?: TextEncoding): Promise<boolean> {
  const tab = useWorkspace.getState().tabs.find((item) => item.id === id)
  const doc = documents.get(id)
  if (!tab || !doc) return false
  try {
    const { text, lineEnding } = doc
    const sourcePath = tab.path ?? tab.recoveredFrom ?? null
    const images = sourcePath && !isPlain(sourcePath) ? noteImageEdits(text) : []
    const encoding = target ?? tab.encoding ?? "utf8"
    const saved = await api.saveNoteAs({
      ...(encoding === "utf8" ? {} : { encoding }),
      title: t("saveAs"),
      text,
      lineEnding,
      suggestedName: sourcePath && target === "utf8" && legacy(tab.encoding)
        ? baseName(sourcePath).replace(/(\.[^.]+)$/, "-UTF8$1")
        : sourcePath ? baseName(sourcePath) : t("untitled"),
      currentRoot: useWorkspace.getState().root,
      notePath: sourcePath,
      images,
    })
    if (!saved) return false
    pausedSaves.delete(id)
    selfWrites.remember(saved.path)
    const current = documents.get(id)
    if (!current) return true
    const names = new Map((saved.imagePaths ?? []).map((name, i) => [images[i].source, name]))
    const written = names.size ? relocateImages(text, images, names) : text
    const live = current.text === text ? written : names.size
      ? relocateImages(current.text, noteImageEdits(current.text), names) : current.text
    const state = useWorkspace.getState()
    state.setTabs(state.tabs.map(item => item.id === id ? { ...item, path: saved.path, encoding, recoveredFrom: undefined } : item))
    if (isPlain(sourcePath) !== isPlain(saved.path)) state.bumpDoc(id)
    if (live !== current.text) {
      documents.setText(id, live)
      state.bumpDoc(id)
    }
    protectExternal.delete(current)
    documents.markSaved(id, written, lineEnding)
    const dirty = documents.isDirty(id)
    state.setDirty(id, dirty)
    if (dirty) scheduleSave(id)
    else setSaveStatus(t("saved"), 2400, id)
    syncWindowTitle()
    await checkpoints.flush(id).catch(error => toast(`${t("recoveryFailed")}: ${explain(error)}`))
    try {
      if (!state.root || saved.rootChanged) await showRoot(saved.root)
      else await refreshTree()
    } catch (error) { toast(explain(error)) }
    return true
  } catch (error) {
    if (!target && errorMessage(error) === "gbk-unrepresentable") {
      const result = await askDialog({ title: t("saveAs"), body: t("gbkSave"), actions: [
        { id: "cancel", label: t("cancel"), tone: "ghost" },
        { id: "as", label: t("saveAs") + " UTF-8", tone: "primary" },
      ] })
      return result.action === "as" && saveAs(id, "utf8")
    }
    toast(resourceError(error))
    return false
  }
}

async function confirmCloseDirty(id: string): Promise<boolean> {
  const pending = flushCell(id)
  if (pending) await pending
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
  pausedSaves.delete(id)
  clearSaveTimer(id)
  documents.remove(id)
  editorBridge.current?.forget(id)
}

// Only keep paths, never discarded text or untitled drafts.
let closedFiles: string[] = []
let reopening = false

export async function reopenClosed() {
  if (reopening) return
  const path = closedFiles.pop()
  if (!path) return toast(t("noClosedFiles"))
  const existing = useWorkspace.getState().tabs.find(tab => tab.path && samePath(tab.path, path))
  if (existing) return activateTab(existing.id)
  reopening = true
  try {
    await openExternalPath(path)
  } finally {
    reopening = false
  }
}

export async function closeTab(id: string) {
  if (!(await confirmCloseDirty(id))) {
    resumeAutoSave(id)
    return false
  }
  const path = useWorkspace.getState().tabs.find(tab => tab.id === id)?.path
  if (path) closedFiles = [...closedFiles.filter(file => !samePath(file, path)), path].slice(-20)
  if (id === useWorkspace.getState().activeId) useWorkspace.getState().setTabViews(captureActiveView())
  dropTab(id)
  const tabs = useWorkspace.getState().tabs.filter((item) => item.id !== id)
  useWorkspace.getState().setTabs(tabs)
  if (useWorkspace.getState().activeId === id) {
    useWorkspace.getState().setActive(tabs[tabs.length - 1]?.id ?? null)
  }
  syncWindowTitle()
  if (id !== GUIDE_ID) await checkpoints.flush(id).catch(error => toast(`${t("recoveryFailed")}: ${explain(error)}`))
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
  const pending = flushCell()
  if (pending) await pending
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
  const pending = flushCell()
  if (pending) await pending
  if (useWorkspace.getState().activeId === id) return
  useWorkspace.getState().setActive(id)
  syncWindowTitle()
}

export function browseImage(id: string, path: string) {
  const state = useWorkspace.getState()
  const current = state.tabs.find(tab => tab.id === id)
  if (state.activeId !== id || !isImage(current?.path) || !isImage(path)) return
  const existing = state.tabs.find(tab => tab.path && samePath(tab.path, path))
  if (existing) return void activateTab(existing.id)
  state.setTabs(state.tabs.map(tab => tab.id === id ? { ...tab, path } : tab))
  syncWindowTitle()
}

export function cycleTab(direction: number) {
  const state = useWorkspace.getState()
  if (!state.tabs.length || !state.activeId) return
  const index = state.tabs.findIndex((tab) => tab.id === state.activeId)
  const next = (index + direction + state.tabs.length) % state.tabs.length
  void activateTab(state.tabs[next].id)
}

export async function createEntry(parent: string, isDir: boolean, txt = false) {
  const choice = await askDialog({
    title: txt ? t("newTxt") : isDir ? t("newFolderPrompt") : t("newFilePrompt"),
    value: "",
    placeholder: isDir ? "notes" : txt ? "note.txt" : "note.md",
    actions: [
      { id: "cancel", label: t("cancel"), tone: "ghost" },
      { id: "ok", label: t("confirm"), tone: "primary" },
    ],
  })
  if (choice.action !== "ok") return
  const name = choice.value.trim() || (isDir ? "notes" : "untitled")
  try {
    const encoding = useWorkspace.getState().newEncoding
    const filename = txt && !/\.txt$/i.test(name) ? name + ".txt" : name
    const path = isDir || encoding === "utf8" ? await api.createEntry(parent, filename, isDir)
      : await api.createEntry(parent, filename, false, encoding)
    if (!isDir) {
      openTabFromNote(path, { text: "", encoding, lineEnding: defaultEnding() }, true)
    }
    await reloadDirectory(parent)
  } catch (error) {
    toast(explain(error))
  }
}

async function retryMigration() {
  const choice = await askDialog({
    title: t("historyTitle"), body: t("historyPending"),
    actions: [
      { id: "cancel", label: t("cancel"), tone: "ghost" },
      { id: "retry", label: t("historyRetry"), tone: "primary" },
    ],
  })
  if (choice.action === "retry") await api.retryHistory().catch(() => toast(t("historyPending")))
}

export async function renameEntry(path: string, directory = false) {
  const original = baseName(path)
  let value = original
  let body: string | undefined
  while (true) {
    const choice = await askDialog({
      title: t("renamePrompt"), value, body,
      selectionEnd: !directory && value.lastIndexOf(".") > 0 ? value.lastIndexOf(".") : undefined,
      actions: [
        { id: "cancel", label: t("cancel"), tone: "ghost" },
        { id: "ok", label: t("rename"), tone: "primary" },
      ],
    })
    value = choice.value.trim()
    if (choice.action !== "ok" || !value || value === original) return
    try {
      const [next, pending] = await api.renamePath(path, value)
      retarget(path, next)
      if (isPlain(path) !== isPlain(next)) {
        const tab = useWorkspace.getState().tabs.find(item => item.path && samePath(item.path, next))
        if (tab) useWorkspace.getState().bumpDoc(tab.id)
      }
      if (pending) await retryMigration()
      invalidateIndex()
      const root = useWorkspace.getState().root
      if (root) {
        await retargetFavorites(root, path, next)
        if (!directory && !isPlain(path) && !isPlain(next)) await updateReferences(root,path,next).catch(error => toast(explain(error)))
      }
      await refreshTree()
      return
    } catch (error) {
      if (String(error) === "exists") body = t("exists")
      else return toast(explain(error))
    }
  }
}

async function updateReferences(root: string, old: string, next: string) {
  const {notes,skipped} = await indexNotes(root)
  const paths = notes.filter(note => note.targets.some(target => samePath(target,old))).map(note => note.path)
  if (skipped.length) toast("未能检查 / Unchecked: " + skipped.join(", "))
  if (!paths.length || useWorkspace.getState().root !== root) return
  const answer = await askDialog({
    title: "更新引用 / Update links (" + paths.length + ")",
    body: paths.join("\n"),
    actions: [{id:"cancel",label:t("cancel"),tone:"ghost"},{id:"ok",label:t("confirm"),tone:"primary"}],
  })
  if (answer.action !== "ok") return
  const failed: string[] = []
  for (const path of paths) {
    try {
      const disk = await api.readNote(path)
      const state = useWorkspace.getState()
      if (state.root !== root) return
      const tab = state.tabs.find(tab => tab.path && samePath(tab.path,path))
      if (legacy(disk.encoding) && !tab && !await confirmText(disk)) continue
      const doc = tab && documents.get(tab.id)
      if (doc && (doc.savedText !== disk.text || doc.savedLineEnding !== disk.lineEnding)) throw Error("conflict")
      const before = doc?.text ?? disk.text
      const text = updatedLinks(before,path,old,next)
      if (text === before) continue
      if (tab && doc) {
        const editor = editorBridge.current
        if (editor?.getDocument()?.id === tab.id && editor.view) {
          const view = editor.view
          if (view.state.readOnly || view.composing || view.state.doc.toString() !== before) throw Error("busy")
          view.dispatch({changes:{from:0,to:before.length,insert:text},userEvent:"input.link"})
        } else {
          documents.setText(tab.id,text)
          state.setDirty(tab.id, documents.isDirty(tab.id))
          state.bumpDoc(tab.id)
          if (state.autoSave) scheduleSave(tab.id)
        }
      } else {
        await api.writeNote(path,text,disk.lineEnding,disk.text,false,false,disk.encoding)
        selfWrites.remember(path)
      }
      invalidateIndex([path])
    } catch { failed.push(path) }
  }
  if (failed.length) {
    const choice = await askDialog({title:"未更新 / Skipped",body:failed.join("\n"),actions:[
      {id:"cancel",label:t("cancel"),tone:"ghost"},{id:"retry",label:"重试 / Retry",tone:"primary"}]})
    if (choice.action === "retry") { invalidateIndex(); await updateReferences(root,old,next) }
  }
}

function retarget(from: string, to: string) {
  closedFiles = closedFiles.map(file => pathStartsWith(file, from) ? to + file.slice(from.length) : file)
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
    body: path + "\n" + t("deleteBody"),
    actions: [
      { id: "cancel", label: t("cancel"), tone: "ghost" },
      { id: "delete", label: t("delete"), tone: "danger" },
    ],
  })
  if (choice.action !== "delete") return
  try {
    const root = useWorkspace.getState().root
    await flushCell()
    await api.deletePath(path)
    invalidateIndex([path])
    if (root) await retargetFavorites(root, path)
    closedFiles = closedFiles.filter(file => !pathStartsWith(file, path))
    const doomed = useWorkspace.getState().tabs.filter((tab) => tab.path && (samePath(tab.path, path) || pathStartsWith(tab.path, path)))
    const removed = new Set<string>()
    for (const tab of doomed) {
      if (documents.isDirty(tab.id)) {
        await detachTabPath(tab.id)
      } else {
        dropTab(tab.id)
        removed.add(tab.id)
      }
    }
    const tabs = useWorkspace.getState().tabs.filter(tab => !removed.has(tab.id))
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
    await api.writeNote(created, note.text, note.lineEnding, null, false, false, note.encoding)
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
  if (isPlain(tab?.path ?? tab?.recoveredFrom)) return
  const doc = tab ? documents.get(tab.id) : undefined
  if (!tab || !doc) return
  const title = noteTitle(tab.path ?? tab.recoveredFrom ?? null, t("untitled"))
  try {
    const markdown = doc.text
    const [{ buildExportDocument }, { workspaceRenderOptions }] = await Promise.all([import("../export/html"), import("../export/markdown")])
    const built = await buildExportDocument({
      markdown,
      title,
      bare: useWorkspace.getState().exportBareHtml,
      ...workspaceRenderOptions(),
      resolveImage: async (src) => {
        const target = localImageTarget(src, false)
        if (!target) return { src }
        return { src, suffix: target.suffix, copy: { source: target.source, fileName: baseName(target.source) } }
      },
    })
    const destination = await api.exportHtml(t("exportHtml"), built.html, `${title}.html`, tab.path ?? tab.recoveredFrom ?? null, built.images, useWorkspace.getState().openExportFolder)
    if (destination) {
      const linked = tab.path && references(doc.text, tab.path).some(link => /\.(md|markdown)$/i.test(link.target))
      const message = destination.revealFailed ? t("exportRevealFailed") + " · " + destination.path : t("exportDone")
      toast(message + (linked ? " · 相对链接需保留目录结构 / Keep linked files in their relative locations" : ""))
    }
  } catch (error) {
    toast(resourceError(error))
  }
}

export function cycleLineEnding() {
  if (activeReadOnly(useWorkspace.getState())) return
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

async function insertImage(file: File | { base64: string; mime: string }) {
  if (activeReadOnly(useWorkspace.getState())) return
  const tab = activeTab()
  if (isPlain(tab?.path ?? tab?.recoveredFrom)) return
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
    const encoded = "base64" in file ? file.base64 : bytesToBase64(new Uint8Array(await file.arrayBuffer()))
    if (!canInsert()) return
    const relative = await api.writeImage(tab.path, encoded, extensionForMime("mime" in file ? file.mime : file.type))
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
        if (!await confirmText(note)) return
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

const pendingReads = new WeakMap<object, symbol>()

export async function onFilesChanged(paths: string[]) {
  invalidateIndex(paths)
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

  for (const [id, path] of affected) {
    const tab = useWorkspace.getState().tabs.find((item) => item.id === id)
    const doc = documents.get(id)
    if (!doc || tab?.path !== path || isViewer(path)) continue
    const { savedText, savedLineEnding } = doc
    const token = Symbol()
    pendingReads.set(doc, token)
    const current = () => pendingReads.get(doc) === token && documents.get(id) === doc &&
      doc.savedText === savedText && doc.savedLineEnding === savedLineEnding &&
      useWorkspace.getState().tabs.some(item => item.id === id && item.path === path)
    let note: NoteFile
    try {
      note = legacy(tab.encoding) ? await api.readNote(tab.path, tab.encoding) : await api.readNote(tab.path)
    } catch (error) {
      if (current() && isLikelyMissing(error)) await handleMissingTab(id)
      continue
    }
    if (!current()) continue
    const changedEncoding = note.encoding && note.encoding !== (tab.encoding ?? "utf8")
    if (changedEncoding && legacy(note.encoding) && (!await confirmText(note) || !current())) continue
    const syncEncoding = () => {
      if (changedEncoding) useWorkspace.getState().setTabs(useWorkspace.getState().tabs.map(item =>
        item.id === id ? { ...item, encoding: note.encoding } : item))
    }
    if (note.text === savedText && note.lineEnding === savedLineEnding && !changedEncoding) continue
    if (note.text === doc.text && note.lineEnding === doc.lineEnding) {
      syncEncoding()
      clearSaveTimer(id)
      pausedSaves.delete(id)
      documents.markSaved(id, note.text, note.lineEnding)
      useWorkspace.getState().setDirty(id, false)
      continue
    }
    if (documents.isDirty(tab.id)) {
      const { text, lineEnding } = doc
      clearSaveTimer(tab.id)
      const choice = await askDialog({
        title: t("conflictTitle"),
        comparison: { mine: text, disk: note.text },
        body: t("conflictBody"),
        dismissAction: "keep",
        actions: [
          { id: "copy", label: t("saveAs"), tone: "ghost" },
          { id: "keep", label: t("keepMine"), tone: "ghost" },
          { id: "reload", label: t("reloadDisk"), tone: "primary" },
        ],
      })
      if (!current() || doc.text !== text || doc.lineEnding !== lineEnding) continue
      if (choice.action === "copy") {
        await documentWrites.run(tab.id, () => saveAs(tab.id))
        continue
      }
      if (choice.action !== "reload") {
        // The user explicitly kept this draft over the observed disk revision.
        // A subsequent external revision must still fail the write precondition.
        if (choice.action === "keep" && documents.get(tab.id) === doc) {
          syncEncoding()
          protectExternal.add(doc)
          documents.markSaved(tab.id, note.text, note.lineEnding)
          useWorkspace.getState().setDirty(tab.id, documents.isDirty(tab.id))
        }
        if (useWorkspace.getState().autoSave) scheduleSave(tab.id)
        else setSaveStatus(t("unsaved"), 0, tab.id)
        continue
      }
    }
    pausedSaves.delete(id)
    protectExternal.delete(doc)
    syncEncoding()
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
  if (!tab?.path || !editorBridge.current || editorBridge.current.getDocument?.()?.id !== tab.id) return state.tabViews
  const view = editorBridge.current.getViewState()
  return { ...state.tabViews, [tab.path]: view }
}

let lastWindowTitle = ""

/** Set the OS title only when the visible label actually changes. */
export function syncWindowTitle() {
  const state = useWorkspace.getState()
  const tab = state.tabs.find((item) => item.id === state.activeId) ?? null
  const name = tab?.id === GUIDE_ID ? t("markdownGuide") : noteTitle(tab?.path ?? null, t("untitled"))
  const dirty = tab && state.dirty[tab.id] ? " •" : ""
  const title = tab ? `${name}${dirty} — Vialo` : "Vialo"
  if (title === lastWindowTitle) return
  lastWindowTitle = title
  void api.setTitle(title)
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
  const pending = flushCell()
  if (pending) await pending
  let ready = false
  try {
    for (;;) {
      const tabs = useWorkspace.getState().tabs
      for (const { id } of tabs) clearSaveTimer(id)
      await Promise.all(tabs.map(({ id }) => documentWrites.settle(id)))
      const plan = captureQuitPlan()
      let discard = false
      if (plan.ids.length) {
        const choice = await plan.confirm()
        if (choice.action === "cancel") return false
        if (!plan.unchanged()) continue
        if (choice.action === "save") {
          for (const id of plan.ids) {
            if (!plan.matches(id)) break
            if (!(await saveBeforeExit(id))) return false
          }
          continue
        }
        discard = choice.action === "discard"
        if (!discard && choice.action !== "keep") return false
      }
      await flushPersistSession()
      if (!plan.unchanged()) continue
      try {
        for (const id of plan.ids) checkpoints.changed(id)
        await checkpoints.flushPending(discard ? new Set(plan.ids) : undefined)
      } catch (error) {
        toast(t("recoveryFailed") + ": " + explain(error))
        return false
      }
      if (plan.unchanged()) {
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

async function restoreDrafts(cancelled: () => boolean, drafts: ReturnType<typeof api.recoverDrafts>) {
  try {
    const entries = await drafts
    if (cancelled()) return
    for (const { id, text, lineEnding, sourcePath, encoding } of entries) {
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
      state.setTabs([...state.tabs, { id, path: null, encoding, recoveredFrom: sourcePath, lineEnding, sourceMode: false }])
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
  const cleanups: Array<() => void> = [trackNavigation()]
  cleanups.push(documents.onContentChange(id => { if (id !== GUIDE_ID) checkpoints.changed(id) }))

  configureSessionPersist(() => {
    const tabViews = captureActiveView()
    useWorkspace.getState().setTabViews(tabViews)
    return buildSessionPatch(useWorkspace.getState(), tabViews)
  })

  editorBridge.onDoc = onDoc
  editorBridge.onImage = (file) => { void insertImage(file) }
  editorBridge.onLink = (url) => { void openLink(url) }
  const commands = { openGuide, reopenClosed, saveActiveAs, saveActive, newUntitled, openFolder, openFile, closeTab, cycleTab, exportActive }
  const onKey = (event: KeyboardEvent) => handleWorkspaceKey(event, commands)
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
  cleanups.push(stopSessionPersist)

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
    // Read drafts concurrently, but merge only after disk tabs are restored.
    // Delay one microtask so a discarded React mount never claims draft locks.
    await Promise.resolve()
    if (cancelled) return
    const drafts = api.recoverDrafts()
    void drafts.catch(() => {}) // restoreDrafts reports errors when the UI is ready.
    try {
      const [settings, packs] = await Promise.all([api.loadSettings(), api.languageFiles().catch(() => ({}))])
      if (cancelled) return
      loadPacks(packs ?? {})
      const fallbackEncoding = settings.fallbackEncoding && settings.fallbackEncoding !== "system" &&
        encodingIds.includes(settings.fallbackEncoding) && legacy(settings.fallbackEncoding) ? settings.fallbackEncoding : "system"
      setEncodingPriority(fallbackEncoding)
      useWorkspace.setState({ fallbackEncoding, newEncoding: encodingIds.find(id => id === settings.newEncoding) ?? "utf8" })
      useWorkspace.setState({ palettes: restorePalettes(settings.palettes) })
      useWorkspace.getState().setTheme(settings.theme === "light" || settings.theme === "dark" ? settings.theme : "system")
      useWorkspace.getState().setLocale(isLocaleChoice(settings.locale) && languageChoices().includes(settings.locale) ? settings.locale : "system")
      useWorkspace.getState().setSidebarCollapsed(settings.sidebarCollapsed)
      useWorkspace.getState().setSidebarWidth(settings.sidebarWidth || 260)
      useWorkspace.getState().setToolbarVisible(settings.toolbarVisible ?? true)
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
      useWorkspace.setState({ showImages: settings.showImages !== false })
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
      useWorkspace.getState().setAiPanelOpen(settings.aiPanelOpen ?? true)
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
          await restoreOpenTabs(settings.openTabs, () => cancelled, async (path, note) => {
            // The launch screen hides Prompt until the workspace is ready.
            if (note.large || legacy(note.encoding)) useWorkspace.getState().setReady(true)
            if (await confirmText(note) && !cancelled) openTabFromNote(path, note, false)
          })
          if (cancelled) return
          const match = useWorkspace.getState().tabs.find((tab) => tab.path && settings.activeTab && samePath(tab.path, settings.activeTab))
          useWorkspace.getState().setActive(match?.id ?? useWorkspace.getState().tabs[0]?.id ?? null)
        } catch {
          /* A missing recent folder still leaves the welcome screen usable. */
        }
      }
    } finally {
      if (!cancelled) await restoreDrafts(() => cancelled, drafts)
      if (!cancelled) useWorkspace.getState().setReady(true)
      if (!cancelled && "__TAURI_INTERNALS__" in window) void api.retryHistory().catch(retryMigration)
      if (!cancelled) {
        void api.takePendingOpenFiles().then((paths) => {
          if (!cancelled && paths.length) void openExternalPaths(paths)
        })
      }
      if (!cancelled && useWorkspace.getState().autoCheckUpdates) {
        void checkForUpdates({ silent: true })
      }
    }
  })()

  return () => {
    cancelled = true
    for (const cleanup of cleanups) cleanup()
  }
}

