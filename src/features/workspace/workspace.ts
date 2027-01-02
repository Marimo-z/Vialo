import { focusGroup, showInGroup, handles, watchBoard, restoreBoard, saveBoard, savedBoard, usePanes, currentGroup, closeMirror } from "./panes"
import { histories } from "../editor/mirror"
import { invoke } from "@tauri-apps/api/core"
import { useGeneral } from "../settings/general"
import { watchPreferences } from "../settings/windowPreferences"
import { afterExport, optionsFor } from "../export/formats"
import { portable } from "../../shared/portable"
import { explain, isLikelyMissing } from "./fileErrors"
export { explain }
import { trackNavigation } from "./navigation"
import { retargetFavorites } from "./favorites"
import { references, indexNotes, invalidateIndex, movedPath, needsRewrite, updatedLinks } from "../knowledge/knowledge"
export { collectMarkdownFiles } from "../knowledge/knowledge"
import { restorePalettes } from "../../themes"
import { GUIDE_ID, guideContent } from "../../app/guide"
import { searchRanges } from "../../shared/lib/search"
import { handleWorkspaceKey } from "./workspaceKeys"
import { captureQuitPlan } from "./quitPlan"
import { checkForUpdates } from "../../app/update"
import { useAiSession } from "../ai/session"
import { api, errorMessage, isLocaleChoice, type LineEnding, type NoteFile, type Space, type Draft } from "../../shared/api"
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
  joinUnder,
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
  useWorkspace.getState().setStatus(!useGeneral.getState().saveFeedback && message===t("saved") ? "" : message)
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

let switching = false
let closing = false
export function spaceFor(root: string) {
  return useWorkspace.getState().spaces.find(item => samePath(item.root, root))
}

let spaceWrites = Promise.resolve()
export function saveSpace(space: Space) {
  const write = spaceWrites.then(async () => {
    const spaces = await api.spaces(space)
    useWorkspace.setState({ spaces })
  })
  spaceWrites = write.catch(() => {})
  return write
}

export function emptySpace(root: string): Space {
  return { id: crypto.randomUUID(), root, pinned: false, tabs: [], active: null }
}

async function fingerprint(text: string, ending: string) {
  const bytes = new TextEncoder().encode(ending + "\n" + text)
  const digest = await crypto.subtle.digest("SHA-256", bytes)
  return Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, "0")).join("")
}

async function snapshotSpace(root: string, discarded: readonly string[] = []) {
  const state = useWorkspace.getState()
  const views = captureActiveView()
  const current = editorBridge.current
  const tabs = await Promise.all(state.tabs.filter(tab => tab.id !== GUIDE_ID && (tab.path || !discarded.includes(tab.id))).map(async tab => {
    const doc = documents.get(tab.id)
    const draft = !discarded.includes(tab.id) && documents.isDirty(tab.id)
    const view = tab.id === state.activeId && current?.getDocument?.()?.id === tab.id
      ? current.getViewState() : views[tab.path ?? tab.id]
    return { id: tab.id, path: tab.path, sourceMode: tab.sourceMode, draft, view,
      baseline: draft && tab.path && doc?.savedText != null ? await fingerprint(doc.savedText, doc.savedLineEnding) : undefined }
  }))
  const expanded = Object.keys(state.expanded).filter(path => state.expanded[path] && !samePath(path,root) && pathStartsWith(path, root))
  const scroll = (state.sidebarMode === "files" && state.filesView === "tree"
    ? document.querySelector<HTMLElement>("#sidebar-panel .tree-wrap")?.scrollTop : undefined) ?? spaceFor(root)?.scroll ?? 0
  saveBoard()
  await saveSpace({ ...(spaceFor(root) ?? emptySpace(root)), active: state.activeId, tabs, expanded, scroll })
}

type Recovered = Draft & { id: string }
async function resumeSpace(space: Space, drafts: Recovered[], cancelled = () => false) {
  const board=savedBoard(space.root)
  const views: ReturnType<typeof captureActiveView> = {}
  for (const tab of space.tabs) if (useGeneral.getState().rememberCursor && tab.view) views[tab.path ?? tab.id] = tab.view
  useWorkspace.getState().setTabViews(views)
  const active = space.tabs.find(tab => tab.id === space.active) ?? space.tabs[0]
  const ordered = active ? [active, ...space.tabs.filter(tab => tab !== active)] : []
  const recovered = new Map(drafts.map(draft => [draft.id,draft]))
  const deferred: ReturnType<typeof useWorkspace.getState>["tabs"] = []
  for (const tab of ordered) {
    if (cancelled()) return
    const draft = recovered.get(tab.id)
    const path = tab.path
    // A deferred tab has no buffer. Never manufacture an empty editable file.
    if (path && !isImage(path) && !draft && useWorkspace.getState().activeId && !board?.groups.some(g=>g.current===tab.id)) {
      deferred.push({ id: tab.id, path, sourceMode: tab.sourceMode, lineEnding: defaultEnding(), deferred: true })
      continue
    }
    const disk = path && !isImage(path) ? await api.readNote(path).catch(error => {
      if (!isLikelyMissing(error)) toast(explain(error))
      return null
    }) : null
    if (cancelled()) return
    if (disk && (disk.large || legacy(disk.encoding))) {
      useWorkspace.getState().setReady(true)
      if (!await confirmText(disk) || cancelled()) {
        if (draft) await restoreDrafts(cancelled, Promise.resolve([draft]))
        continue
      }
    }
    if (draft && disk && (draft.encoding && disk.encoding && draft.encoding !== disk.encoding || tab.baseline !== await fingerprint(disk.text, disk.lineEnding))) {
      // Keep both sides of an external edit. The recovered copy has no write target.
      openTabFromNote(path!, disk, false)
      await restoreDrafts(cancelled, Promise.resolve([draft]))
      toast(t("draftConflict"))
      continue
    }
    if (cancelled() || (!draft && !disk && !isImage(path) && (path || tab.draft))) continue
    if (documents.get(tab.id)) continue
    const id = tab.id
    const lineEnding = draft?.lineEnding ?? disk?.lineEnding ?? defaultEnding()
    documents.create(id, disk?.text ?? draft?.text ?? "", disk?.lineEnding ?? lineEnding, !!draft && !disk)
    if (draft) {
      checkpoints.restored(id)
      if (disk) documents.replace(id, draft.text, lineEnding, false)
    }
    const state = useWorkspace.getState()
    state.setTabs([...state.tabs, { id, path: disk || isImage(path) ? path : null, recoveredFrom: disk ? null : draft?.sourcePath,
      sourceMode: tab.sourceMode, encoding: draft?.encoding ?? disk?.encoding, lineEnding }])
    state.setDirty(id, documents.isDirty(id))
    if (!state.activeId) state.setActive(id)
  }
  if (cancelled()) return
  const state = useWorkspace.getState()
  const order = new Map(space.tabs.map((tab,index) => [tab.id,index]))
  state.setTabs([...state.tabs,...deferred].sort((a,b) => (order.get(a.id) ?? -1) - (order.get(b.id) ?? -1)))
  state.setActive(state.tabs.find(tab => tab.id === space.active)?.id ?? state.activeId)
  if(board) restoreBoard(board)
  syncWindowTitle()
}

export async function showRoot(root: string, startup = false) {
  if (switching || relocating) throw Error(t("spaceBusy"))
  switching = true
  const previous = useWorkspace.getState().root
  const changing = !!previous && !samePath(previous, root)
  try {
    const entries = await api.listDir(root)
    const target = spaceFor(root)
    const restoring = !startup && (changing || (!previous && !useWorkspace.getState().tabs.length))
    const draftIds = restoring ? target?.tabs.filter(tab => tab.draft).map(tab => tab.id) ?? [] : []
    const drafts = draftIds.length ? await api.recoverDrafts(draftIds) : []
    if (draftIds.some(id => !drafts.some(entry => entry.id === id))) throw Error(t("recoveryFailed"))
    if (changing) {
      await flushCell()
      const tabs = useWorkspace.getState().tabs
      for (const { id } of tabs) clearSaveTimer(id)
      await Promise.all(tabs.map(({ id }) => documentWrites.settle(id)))
      const plan = captureQuitPlan()
      await Promise.all(tabs.map(({ id }) => checkpoints.flush(id)))
      await snapshotSpace(previous)
      await api.activateSpace(root)
      if (tabs !== useWorkspace.getState().tabs || !plan.unchanged() || plan.ids.some(id => !plan.matches(id))) {
        await api.activateSpace(previous)
        throw Error(t("recoveryFailed"))
      }
      for (const { id } of tabs) {
        checkpoints.suspend(id)
        dropTab(id)
      }
      closedFiles = []
      invalidateIndex()
      useWorkspace.setState({ tabs: [], activeId: null, dirty: {}, tabViews: {}, expanded: {}, docGen: {} })
    } else {
      await api.activateSpace(root)
    }
    if (changing || !previous) useWorkspace.setState({ expanded: {} })
    displayRoot(root, entries)
    if (restoring && target) await resumeSpace(target, drafts)
    if (restoring) await restoreTree(root,target)
    if (!startup) persistPreference()
    syncWindowTitle()
  } catch (error) {
    switching = false
    if (changing) resumeAfterCancelledQuit()
    throw error
  } finally {
    switching = false
  }
}

async function restoreTree(root: string, space?: Space) {
  if (!space) return
  const expanded = new Set(space.expanded ?? [])
  async function expand(nodes: TreeNode[]) {
    for (const node of nodes) {
      const state = useWorkspace.getState()
      if (state.root !== root) return
      if (!node.isDir || !expanded.has(node.path) || state.expanded[node.path] === false) continue
      const children = node.children ?? await api.listDir(node.path).then(rows => rows.map(toNode)).catch(() => null)
      if (!children || useWorkspace.getState().root !== root || useWorkspace.getState().expanded[node.path] === false) continue
      state.updateChildren(node.path, children)
      state.setExpanded(node.path,true)
      await expand(children)
    }
  }
  await expand(useWorkspace.getState().tree?.children ?? [])
  if (space.scroll != null && typeof requestAnimationFrame === "function") requestAnimationFrame(() => {
    const container = document.querySelector<HTMLElement>("#sidebar-panel .tree-wrap")
    const state = useWorkspace.getState()
    if (container && state.root === root && state.filesView === "tree" && state.sidebarMode === "files") container.scrollTop = space.scroll!
  })
}

function displayRoot(root: string, entries: Awaited<ReturnType<typeof api.listDir>>) {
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
    return true
  } catch (error) {
    if (isLikelyMissing(error) && root === useWorkspace.getState().root) {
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
      await activateRemaining(tabs)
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
      await activateRemaining(tabs)
    }
    syncWindowTitle()
    return
  }
  await detachTabPath(id)
}

async function handleMissingRoot(root: string) {
  if (spaceFor(root)?.pinned) {
    toast(t("missingFolder"))
    return
  }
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
  const tabs = useWorkspace.getState().tabs.filter((tab) => !!documents.get(tab.id) || tab.deferred && !doomed.includes(tab))
  useWorkspace.getState().setTabs(tabs)
  if (!tabs.some((tab) => tab.id === useWorkspace.getState().activeId)) {
    await activateRemaining(tabs)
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
    if (existing.deferred) materialize(existing.id,path,note)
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

export function restoreVersion(text: string, source?: string) {
  newUntitled()
  const state = useWorkspace.getState()
  const id = state.activeId!
  if (source) state.setTabs(state.tabs.map(tab => tab.id === id ? { ...tab, recoveredFrom: source } : tab))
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
    if (isLikelyMissing(error) && !spaceFor(path)?.pinned) forgetRecentRoot(path)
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
    if (!await checkOtherDraft(opened.path)) return
    if (!isViewer(opened.path) && !useWorkspace.getState().root) await showRoot(opened.root)
    openTabFromNote(opened.path, opened, true)
  } catch (error) {
    toast(explain(error))
  }
}

/** Open a file handed over by the OS (Open With / double-click). */
export async function openDroppedItems(destination?: () => number | undefined) {
  try {
    const target = activeTab()?.id
    const { folder, notes, skipped, images = [] } = await api.takeDrop()
    for (const image of images) {
      if (target !== activeTab()?.id) break
      await insertImage(image)
    }
    if (folder) await showRoot(folder)
    if (skipped) toast(t("dropSkipped"))
    // A multi-file drop creates one pane and opens siblings as tabs in it.
    for (const path of notes) await openExternalPath(path, folder ? undefined : destination)
  } catch (error) {
    toast(errorMessage(error) === "multiple-folders" ? t("dropOneFolder") : explain(error))
  }
}

export async function openExternalPath(path: string, destination?: () => number | undefined) {
  if (isImage(path)) return openPath(path)
  try {
    const opened = await api.openExternalNote(path, useWorkspace.getState().root)
    if (!await confirmText(opened)) return
    if (!await checkOtherDraft(opened.path)) return
    if (!isViewer(opened.path) && !useWorkspace.getState().root) await showRoot(opened.root)
    openAtDestination(opened.path,opened,destination)
  } catch (error) {
    toast(explain(error))
  }
}

async function checkOtherDraft(path:string) {
  const { spaces, root } = useWorkspace.getState()
  const owner = spaces.find(space => (!root || !samePath(space.root,root)) &&
    space.tabs.some(tab => tab.draft && tab.path && samePath(tab.path,path)))
  if (!owner) return true
  const choice = await askDialog({title:t("unsaved"),body:path+"\n"+owner.root,
    actions:[{id:"cancel",label:t("cancel"),tone:"ghost"},{id:"open",label:t("openFolder"),tone:"primary"}]})
  if (choice.action === "open") {
    await openRecent(owner.root)
    const tab = useWorkspace.getState().tabs.find(tab => tab.path && samePath(tab.path,path))
    if (tab) await activateTab(tab.id)
  }
  return false
}

async function openExternalPaths(paths: string[]) {
  for (const path of paths) {
    await openExternalPath(path)
  }
}

function openAtDestination(path:string, note:NoteFile, destination?:()=>number|undefined) {
  if (!destination) return openTabFromNote(path,note,true)
  const index=destination()
  if(index===undefined)return
  focusGroup(index)
  const id=openTabFromNote(path,note,false)
  showInGroup(index,id)
  syncWindowTitle()
}

export async function openPath(path: string, destination?: () => number | undefined) {
  const existing = useWorkspace.getState().tabs.find((tab) => tab.path && samePath(tab.path, path))
  if (existing) {
    if(destination && existing.deferred && !await loadPaneTab(existing.id,()=>true))return
    const index=destination?.()
    if(!destination || index!==undefined)await activateTab(existing.id,index)
    return
  }
  try {
    if (isImage(path)) {
      await flushCell()
      openAtDestination(path,{ text: "", lineEnding: "lf" },destination)
      return
    }
    if (!await checkOtherDraft(path)) return
    const note = await api.readNote(path)
    if (!await confirmText(note)) return
    openAtDestination(path,note,destination)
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
    if (!tab && !await checkOtherDraft(path)) return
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
  if (movingTabs.has(id)) throw Error(t("spaceBusy"))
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
        if (portable && (errorMessage(reason) === "portable-offline" ||
            /os error (?:5|19|21|39|112|1167)\b/.test(errorMessage(reason)))) {
          clearSaveTimer(id)
          pausedSaves.add(id)
          const { action } = await askDialog({
            title: t("unsaved"), body: t("driveError") + "\n" + path,
            actions: [
              { id: "cancel", label: t("cancel"), tone: "ghost" },
              { id: "as", label: t("saveAs"), tone: "secondary" },
              { id: "retry", label: t("historyRetry"), tone: "primary" },
            ],
          })
          if (action === "as" && await saveAs(id, undefined, true)) return
          if (action !== "retry" || documents.get(id)?.text !== text ||
              useWorkspace.getState().tabs.find(tab => tab.id === id)?.path !== path) throw reason
          continue
        }
        if (errorMessage(reason) !== "snapshot-failed") throw reason
        clearSaveTimer(id)
        pausedSaves.add(id)
        const { action } = await askDialog({
          title: t("snapshotError"),
          body: path,
          actions: [
            { id: "cancel", label: t("cancel"), tone: "ghost" },
            { id: "as", label: t("saveAs"), tone: "secondary" },
            { id: "skip", label: t("skipSnapshot"), tone: "secondary" },
            { id: "retry", label: t("historyRetry"), tone: "primary" },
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
  if (switching || movingTabs.has(id) || pausedSaves.has(id) || !useWorkspace.getState().autoSave) {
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
        forgetViews(id)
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

async function saveAs(id: string, target?: TextEncoding, rescue = false): Promise<boolean> {
  const tab = useWorkspace.getState().tabs.find((item) => item.id === id)
  const doc = documents.get(id)
  if (!tab || !doc) return false
  try {
    const { text, lineEnding } = doc
    const sourcePath = tab.path ?? tab.recoveredFrom ?? null
    // If the source volume is unavailable, still let the user rescue the text.
    const images = !rescue && sourcePath && !isPlain(sourcePath) ? noteImageEdits(text) : []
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
      if (!state.root) await showRoot(saved.root)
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

function forgetViews(id: string) {
  histories.delete(id)
  for (const handle of handles.values()) handle.forget(id)
  if (!handles.size) editorBridge.current?.forget(id)
}

function dropTab(id: string) {
  pausedSaves.delete(id)
  clearSaveTimer(id)
  documents.remove(id)
  forgetViews(id)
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
  if (closeMirror(id)) {
    if(!currentGroup().current && currentGroup().slots.length) await activateRemaining(groupTabs())
    syncWindowTitle()
    return true
  }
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
    await activateRemaining(tabs)
    if (!tabs.length && useGeneral.getState().lastNew && !useWorkspace.getState().tabs.length) newUntitled()
  }
  syncWindowTitle()
  if (id !== GUIDE_ID) await checkpoints.flush(id).catch(error => toast(`${t("recoveryFailed")}: ${explain(error)}`))
  return true
}

// Keep the active buffer until last so bulk close never opens a deferred
// document that is about to be closed as well.
async function closeGroup(ids: string[]) {
  const { activeId } = useWorkspace.getState()
  if (activeId && ids.includes(activeId)) {
    ids = [...ids.filter(id => id !== activeId), activeId]
  }
  for (const id of ids) {
    if (!(await closeTab(id))) break
  }
}

function groupTabs() {
  const {tabs}=useWorkspace.getState()
  return usePanes.getState().groups.length===1?tabs:currentGroup().slots.flatMap(s=>tabs.filter(t=>t.id===s.id))
}

export async function closeOtherTabs(id: string) {
  await closeGroup(groupTabs().filter(tab => tab.id !== id).map(tab => tab.id))
}

export async function closeTabsToLeft(id: string) {
  const tabs=groupTabs()
  const index = tabs.findIndex(tab => tab.id === id)
  if (index > 0) await closeGroup(tabs.slice(0, index).map(tab => tab.id))
}

export async function closeTabsToRight(id: string) {
  const tabs=groupTabs()
  const index = tabs.findIndex(tab => tab.id === id)
  if (index >= 0) await closeGroup(tabs.slice(index + 1).map(tab => tab.id))
}

export async function closeSavedTabs() {
  const pending = flushCell()
  if (pending) await pending
  await closeGroup(groupTabs().filter(tab => !documents.isDirty(tab.id)).map(tab => tab.id))
}

export async function closeAllTabs() {
  await closeGroup(groupTabs().map(tab => tab.id))
}

function materialize(id:string, path:string, note:NoteFile) {
  const state = useWorkspace.getState()
  if (!state.tabs.some(t => t.id === id && t.deferred && t.path === path)) return
  documents.create(id,note.text,note.lineEnding)
  state.setTabs(state.tabs.map(t => t.id === id ? { ...t, deferred:false, encoding:note.encoding, lineEnding:note.lineEnding } : t))
}

async function activateRemaining(tabs: ReturnType<typeof useWorkspace.getState>["tabs"]) {
  const state = useWorkspace.getState()
  if(usePanes.getState().groups.length>1)tabs=groupTabs()
  state.setActive(null)
  const next = [...tabs].reverse().find(tab => !tab.deferred) ?? tabs.at(-1)
  if (next) await activateTab(next.id)
}

// A drag can expose a restored tab in a background pane. Load it without
// activating that pane or cancelling an unrelated foreground activation.
export async function loadPaneTab(id:string, valid:()=>boolean) {
  const state=useWorkspace.getState()
  const tab=state.tabs.find(t=>t.id===id)
  if(!tab || !valid())return false
  if(!tab.deferred)return true
  if(!tab.path)return false
  const current=()=>valid() && state.root===useWorkspace.getState().root && useWorkspace.getState().tabs.includes(tab)
  try {
    if(!await checkOtherDraft(tab.path) || !current())return false
    const note=await api.readNote(tab.path)
    if(!current() || !await confirmText(note) || !current())return false
    materialize(id,tab.path,note)
    return true
  } catch(error) {
    if(current())toast(explain(error))
    return false
  }
}

let activation = 0
export async function activateTab(id: string, destination?:number) {
  const request = ++activation
  const pending = flushCell()
  if (pending) await pending
  const state = useWorkspace.getState()
  const tab = state.tabs.find(t => t.id === id)
  if (!tab || (state.activeId === id && destination===undefined) || request !== activation) return
  const target=destination===undefined?currentGroup():usePanes.getState().groups[destination]
  const origin=currentGroup()
  const current=()=>request===activation && currentGroup()===origin && useWorkspace.getState().activeId===state.activeId &&
    (destination===undefined || usePanes.getState().groups[destination]===target)
  if(tab.deferred && (!await loadPaneTab(id,current) || !current()))return
  if(destination===undefined)state.setActive(id)
  else showInGroup(destination,id)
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
  const list=usePanes.getState().groups.length>1?currentGroup().slots:state.tabs
  if(!list.length)return
  const index=list.findIndex(t=>t.id===state.activeId)
  void activateTab(list[(index+direction+list.length)%list.length].id)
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
      const name = directory || isImage(path) || /\.(md|markdown|txt)$/i.test(value)
        ? value : value + (isPlain(path) ? ".txt" : ".md")
      await changeLocation(path, name)
      return
    } catch (error) {
      if (String(error) === "exists") body = t("exists")
      else return toast(explain(error))
    }
  }
}

export async function moveEntry(path: string, directory: string) {
  if (samePath(parentDir(path), directory) || pathStartsWith(directory, path)) return
  try { await changeLocation(path, baseName(path), directory) }
  catch (error) { toast(explain(error)) }
}

let relocating = false
const movingTabs = new Set<string>()
async function changeLocation(path: string, name: string, directory?: string) {
  const { root } = useWorkspace.getState()
  if (switching || relocating) throw Error(t("spaceBusy"))
  if (directory && (!root || !pathStartsWith(path, root) || !pathStartsWith(directory, root))) return
  if (/[\\/]/.test(name) || name === "." || name === "..") throw Error("bad-name")
  const proposed = joinUnder(directory ?? parentDir(path), name)
  if (!proposed) throw Error("bad-name")
  relocating = true
  let affected: string[] = []
  try {
    await flushCell()
    let sources: string[] = []
    if (root && pathStartsWith(path, root)) {
      const { notes, skipped } = await indexNotes(root, () => useWorkspace.getState().root !== root)
      if (useWorkspace.getState().root !== root) return
      sources = notes.filter(note => note.targets.some(target =>
        needsRewrite(note.path, target, path, proposed))).map(note => note.path)
      if (sources.length || skipped.length) {
        const answer = await askDialog({
          title: t("updateLinks") + " (" + sources.length + ")",
          body: [...sources, ...(skipped.length ? [t("uncheckedLinks"), ...skipped] : [])].join("\n"),
          actions: [
            { id: "cancel", label: t("cancel"), tone: "ghost" },
            { id: "skip", label: t("keepLinks"), tone: "secondary" },
            ...(sources.length ? [{ id: "ok", label: t("updateLinks"), tone: "primary" as const }] : []),
          ],
        })
        if (answer.action === "skip") sources = []
        else if (answer.action !== "ok") return
      }
    }
    if (useWorkspace.getState().root !== root) return
    affected = useWorkspace.getState().tabs.filter(tab => tab.path && pathStartsWith(tab.path, path)).map(tab => tab.id)
    for (const id of affected) {
      movingTabs.add(id)
      clearSaveTimer(id)
    }
    await Promise.all(affected.map(async id => {
      await documentWrites.settle(id)
      await checkpoints.flush(id)
    }))
    const [next, pending] = await api.renamePath(path, name, directory)
    retarget(path, next)
    invalidateIndex()
    if (isPlain(path) !== isPlain(next)) {
      const tab = useWorkspace.getState().tabs.find(item => item.path && samePath(item.path, next))
      if (tab) useWorkspace.getState().bumpDoc(tab.id)
    }
    for (const id of affected) movingTabs.delete(id)
    if (root) {
      await retargetFavorites(root, path, next).catch(error => toast(explain(error)))
      if (sources.length) await updateReferences(root, path, next, sources)
    }
    if (pending) await retryMigration()
    await spaceWrites
    await refreshTree()
  } finally {
    relocating = false
    for (const id of affected) {
      movingTabs.delete(id)
      resumeAutoSave(id)
    }
  }
}

async function updateReferences(root: string, old: string, next: string, sources: string[]) {
  const failed: string[] = []
  for (const source of sources) {
    const path = movedPath(source, old, next)
    try {
      const disk = await api.readNote(path)
      const state = useWorkspace.getState()
      if (state.root !== root) return
      const tab = state.tabs.find(tab => tab.path && samePath(tab.path,path))
      if (state.spaces.some(space => !samePath(space.root, root) &&
        space.tabs.some(item => item.draft && item.path && samePath(item.path, path)))) throw Error("conflict")
      if (legacy(disk.encoding) && (!tab || tab.deferred) && !await confirmText(disk)) continue
      const doc = tab && documents.get(tab.id)
      if (doc && (doc.savedText !== disk.text || doc.savedLineEnding !== disk.lineEnding)) throw Error("conflict")
      const before = doc?.text ?? disk.text
      const text = updatedLinks(before,source,old,next)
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
    } catch { failed.push(source) }
  }
  if (failed.length) {
    const choice = await askDialog({title:t("skippedLinks"),body:failed.map(path => movedPath(path, old, next)).join("\n"),actions:[
      {id:"cancel",label:t("cancel"),tone:"ghost"},{id:"retry",label:t("historyRetry"),tone:"primary"}]})
    if (choice.action === "retry") { invalidateIndex(); await updateReferences(root,old,next,failed) }
  }
}

export function retargetSpace(space: Space, from: string, to: string) {
  const move = (path: string) => pathStartsWith(path, from) ? to + path.slice(from.length) : path
  return { ...space, root: move(space.root), expanded:space.expanded?.map(move), tabs: space.tabs.map(tab => ({...tab,path: tab.path && move(tab.path)})) }
}

export async function relocateWorkspace(from:string,to:string) {
  const space = spaceFor(from)
  if (!space || spaceFor(to)) throw Error(t("exists"))
  const entries = await api.listDir(to)
  if (await api.linkHistory(from,to)) await api.retryHistory()
  await saveSpace(retargetSpace(space,from,to))
  if (useWorkspace.getState().root === from) {
    await api.activateSpace(to)
    displayRoot(to,entries)
  }
  retarget(from,to)
  if (useWorkspace.getState().root === to) {
    await restoreTree(to,spaceFor(to))
    await onFilesChanged([to])
    persistPreference()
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
  const { spaces, tabs, tabViews, expanded } = useWorkspace.getState()
  useWorkspace.setState({expanded:Object.fromEntries(Object.entries(expanded).map(([path,open]) =>
    [pathStartsWith(path,from) ? to + path.slice(from.length) : path, open]))})
  for (const tab of tabs) if (tab.path && pathStartsWith(tab.path,to) && documents.isDirty(tab.id)) checkpoints.changed(tab.id)
  useWorkspace.getState().setTabViews(Object.fromEntries(Object.entries(tabViews).map(([path,view]) =>
    [pathStartsWith(path,from) ? to + path.slice(from.length) : path, view])))
  for (const space of spaces) {
    if (pathStartsWith(space.root,from) || space.expanded?.some(path => pathStartsWith(path,from)) || space.tabs.some(tab => tab.path && pathStartsWith(tab.path,from))) {
      void saveSpace(retargetSpace(space,from,to)).catch(error => toast(explain(error)))
    }
  }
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
    const affected = useWorkspace.getState().tabs.filter(tab => tab.path && pathStartsWith(tab.path,path))
    for (const tab of affected) clearSaveTimer(tab.id)
    await Promise.all(affected.map(async tab => {
      await documentWrites.settle(tab.id)
      await checkpoints.flush(tab.id)
    }))
    const pending = await api.deletePath(path)
    invalidateIndex([path])
    if (root) await retargetFavorites(root, path).catch(error => toast(explain(error)))
    const { expanded, spaces, tabViews } = useWorkspace.getState()
    useWorkspace.setState({
      expanded: Object.fromEntries(Object.entries(expanded).filter(([key]) => !pathStartsWith(key, path))),
      tabViews: Object.fromEntries(Object.entries(tabViews).filter(([key]) => !pathStartsWith(key, path))),
    })
    for (const space of spaces) {
      const tabs = space.tabs.flatMap(tab => {
        if (!tab.path || !pathStartsWith(tab.path, path)) return [tab]
        return tab.draft ? [{ ...tab, path: null }] : []
      })
      const folders = space.expanded?.filter(dir => !pathStartsWith(dir, path))
      if (tabs.length !== space.tabs.length || tabs.some((tab, i) => tab !== space.tabs[i]) ||
          folders?.length !== space.expanded?.length) {
        const active = tabs.some(tab => tab.id === space.active) ? space.active : tabs[0]?.id ?? null
        await saveSpace({ ...space, tabs, expanded: folders, active }).catch(error => toast(explain(error)))
      }
    }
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
      await activateRemaining(tabs)
    }
    if (pending) await retryMigration()
    await refreshTree()
  } catch (error) {
    for (const tab of useWorkspace.getState().tabs) if (tab.path && pathStartsWith(tab.path,path) && documents.isDirty(tab.id)) resumeAutoSave(tab.id)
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

export async function copyPath(path: string, message = t("copiedPath")) {
  try {
    await navigator.clipboard.writeText(path)
    toast(message)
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

export async function exportActive(bare = useWorkspace.getState().exportBareHtml) {
  const tab = activeTab()
  if (isPlain(tab?.path ?? tab?.recoveredFrom)) return
  const doc = tab ? documents.get(tab.id) : undefined
  if (!tab || !doc) return
  const title = noteTitle(tab.path ?? tab.recoveredFrom ?? null, t("untitled"))
  try {
    const markdown = doc.text
    const id = bare ? "bare" : "html"
    const opts = optionsFor(id)
    const [{ buildExportDocument }, { workspaceRenderOptions }] = await Promise.all([import("../export/html"), import("../export/markdown")])
    const built = await buildExportDocument({
      markdown,
      title,
      bare, dark: opts.theme === "dark" || (opts.theme === "system" && document.documentElement.dataset.theme === "dark"), sourceMath: opts.sourceMath,
      ...workspaceRenderOptions(),
      resolveImage: async (src) => {
        const target = localImageTarget(src, false)
        if (!target) return { src }
        if (opts.embed) {
          const path = tab.path ?? tab.recoveredFrom
          const dir = path ? parentDir(path) : useWorkspace.getState().root
          const file = /^(?:[a-z]:\/|\/)/i.test(target.source) ? target.source : dir && joinUnder(dir, target.source)
          if (!file) throw new Error(src)
          const image = await api.readBytes(await api.exposeImage(file))
          return { src: "data:" + image.mime + ";base64," + image.base64 + target.suffix }
        }
        return { src, suffix: target.suffix, copy: { source: target.source, fileName: baseName(target.source) } }
      },
    })
    const destination = await api.exportHtml(t("exportHtml"), built.html, `${title}.html`, tab.path ?? tab.recoveredFrom ?? null, built.images, afterExport(id, useWorkspace.getState().openExportFolder))
    if (destination) {
      const linked = tab.path && references(doc.text, tab.path).some(link => /\.(md|markdown)$/i.test(link.target))
      const message = destination.revealFailed ? t("exportRevealFailed") + " · " + destination.path : t("exportDone")
      toast(message + (linked ? " · " + t("keepStructure") : ""))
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
        await activateTab(id)
        if (useWorkspace.getState().activeId !== id) return
      } else {
        const note = await api.readNote(absolute)
        if (linkRequest !== request || useWorkspace.getState().activeId !== sourceId || !await checkOtherDraft(absolute)) return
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
  if (switching) return
  invalidateIndex(paths)
  const external = selfWrites.filterExternal(paths)
  if (!external.length) return

  const root = useWorkspace.getState().root
  if (root && external.some((path) => pathStartsWith(path, root) || samePath(parentDir(path), root))) {
    try {
      const refreshed = await refreshTree()
      if (root !== useWorkspace.getState().root || !refreshed) return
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
    forgetViews(tab.id)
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

export async function installPreparedUpdate() {
  if (switching || relocating || closing || !useWorkspace.getState().ready) throw Error(t("spaceBusy"))
  closing = true
  try {
    if (!(await prepareToQuit())) return
    await api.finishUpdate(true)
  } catch (error) {
    resumeAfterCancelledQuit()
    throw error
  } finally {
    closing = false
  }
}

export async function prepareToQuit(): Promise<boolean> {
  saveBoard()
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
      try {
        await flushPersistSession()
        if (!plan.unchanged()) continue
        for (const id of plan.ids) checkpoints.changed(id)
        const root = useWorkspace.getState().root
        if (root && "__TAURI_INTERNALS__" in window) await snapshotSpace(root, discard ? plan.ids : [])
        await checkpoints.flushPending(discard ? new Set(plan.ids) : undefined)
      } catch (error) {
        // A disconnected drive must not trap a user who already rescued every
        // document. Recheck after the prompt in case another edit arrived.
        if (portable && !plan.ids.length && plan.unchanged()) {
          const result = await askDialog({
            title: t("saveFailed"), body: t("exitPortable") + "\n" + explain(error),
            actions: [
              { id: "cancel", label: t("cancel"), tone: "ghost" },
              { id: "close", label: t("close"), tone: "secondary" },
              { id: "retry", label: t("historyRetry"), tone: "primary" },
            ],
          })
          if (result.action === "retry") continue
          ready = result.action === "close" && plan.unchanged()
          return ready
        }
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
      const { spaces, root } = useWorkspace.getState()
      if (root && spaces.some(space => !samePath(space.root, root) && space.tabs.some(tab => tab.id === id))) continue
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
  const cleanups: Array<() => void> = [trackNavigation(),watchBoard()]
  cleanups.push(documents.onContentChange(id => { if (id !== GUIDE_ID) checkpoints.changed(id) }))

  configureSessionPersist(() => {
    const tabViews = captureActiveView()
    useWorkspace.getState().setTabViews(tabViews)
    return buildSessionPatch(useWorkspace.getState(), tabViews)
  })

  editorBridge.onDoc = onDoc
  editorBridge.onImage = (file) => { void insertImage(file) }
  editorBridge.onLink = (url) => { void openLink(url) }
  const commands = { openGuide, reopenClosed, saveActiveAs, saveActive, newUntitled, openFolder, openFile, closeTab, cycleTab }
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

  if ("__TAURI_INTERNALS__" in window) void api.onSpaceMove((root,from,to) => {
    if (cancelled || switching || root !== useWorkspace.getState().root) return
    retarget(from,to)
    void retargetFavorites(root,from,to)
    invalidateIndex()
  }).then(unlisten => { if (cancelled) unlisten(); else cleanups.push(unlisten) })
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
  function requestClose(force = false) {
    if (switching || closing || !useWorkspace.getState().ready || useWorkspace.getState().dialog) return
    closing = true
    void (async () => {
      try {
        if (!force && useGeneral.getState().tray && /Win/.test(navigator.platform)) {
          await invoke("hide_to_tray", { restore:t("appRestore"), quit:t("appQuit") })
          return
        }
        if (await prepareToQuit()) await api.destroyWindow()
      } catch (error) {
        resumeAfterCancelledQuit()
        toast(explain(error))
      } finally {
        closing = false
      }
    })()
  }
  cleanups.push(watchPreferences(()=>requestClose(true)))
  void api.onCloseRequested(event=>{
    event.preventDefault()
    requestClose()
  }).then(unlisten=>{
    if (cancelled) unlisten()
    else cleanups.push(unlisten)
  })

  void (async () => {
    // Inactive workspaces keep their own checkpoints on disk.
    // Delay one microtask so a discarded React mount never claims draft locks.
    await Promise.resolve()
    if (cancelled) return
    let drafts: ReturnType<typeof api.recoverDrafts> | undefined
    try {
      const [settings, packs] = await Promise.all([api.loadSettings(), api.languageFiles().catch(() => ({}))])
      if (cancelled) return
      const spaces = "__TAURI_INTERNALS__" in window ? await api.spaces() : []
      if (cancelled) return
      useWorkspace.setState({ spaces })
      const prefs=useGeneral.getState()
      const startupRoot=prefs.startup==="folder" && prefs.folder && settings.recentRoots.includes(prefs.folder)
        ? prefs.folder : settings.lastRoot
      const inactive = spaces.filter(space => startupRoot && !samePath(space.root,startupRoot))
      drafts = api.recoverDrafts(undefined, inactive.flatMap(space => space.tabs.map(tab => tab.id)))
      void drafts.catch(() => {})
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
      useWorkspace.getState().setTabViews(prefs.rememberCursor ? settings.tabViews ?? {} : {})
      useWorkspace.getState().setAiPanelOpen(settings.aiPanelOpen ?? true)
      useWorkspace.getState().setAiPanelWidth(settings.aiPanelWidth || 360)
      useWorkspace.getState().setRecent(settings.recentRoots)
      applyTheme(useWorkspace.getState().theme)
      void useAiSession.getState().loadConfig().catch(() => undefined)
      applyTypography()
      void applyCustomTheme(useWorkspace.getState().customTheme)
      syncWindowTitle()
      if (startupRoot) {
        try {
          const root = await api.openKnownRoot(startupRoot)
          if (cancelled) return
          await showRoot(root,true)
          const space = spaceFor(root)
          const recovered = await drafts.catch(() => [])
          const session = space ?? emptySpace(root)
          if (prefs.startup==="blank") {
            newUntitled()
          } else if (space?.tabs.length) {
            await resumeSpace(space, recovered, () => cancelled)
          } else {
            const tabs = (startupRoot===settings.lastRoot ? settings.openTabs : []).filter(path => !isViewer(path)).map(path => ({
              path, id:nextId(), view:settings.tabViews?.[path], sourceMode:false, draft:false,
            }))
            const active = tabs.find(tab => settings.activeTab && samePath(tab.path,settings.activeTab))?.id ?? null
            await resumeSpace({ ...session,tabs,active },recovered,() => cancelled)
          }
          if (!cancelled) await restoreTree(root,space)
        } catch (error) {
          if (!cancelled) toast(explain(error))
        }
      }
    } catch (error) {
      if (!cancelled) toast(explain(error))
    } finally {
      if (!cancelled) await restoreDrafts(() => cancelled, drafts ?? api.recoverDrafts())
      if (!cancelled && useGeneral.getState().startup==="blank" && !useWorkspace.getState().tabs.length) newUntitled()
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

