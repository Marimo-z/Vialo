import { dockFile, splitPath } from "../workspace/PaneControls"
import { usePanes } from "../workspace/panes"
import { storePreference } from "../../shared/portable"
import { linkForClipboard, startImageDrag } from "../editor/imageDrag"
import { isImage, isPlain } from "../../shared/textFiles"
import { FileIcon } from "../../shared/ui/FileIcon"
import { GUIDE_ID } from "../../app/guide"
import { pathStartsWith, workspacePath } from "../../shared/lib/paths"
import { memo, useEffect, useLayoutEffect, useMemo, useRef, type KeyboardEvent as ReactKeyboardEvent, useState, useSyncExternalStore, type MouseEvent as ReactMouseEvent } from "react"
import { documents } from "../../shared/docs"
import { editorSnapshot } from "../ai/apply"
import { useAiSession } from "../ai/session"
import { CONTEXT_CHAR_LIMIT } from "../ai/types"
import { parseOutline, sectionBody, outlineHasChildren, outlineIsVisible, type AnchoredHeading } from "../editor/outline"
import { setAiPanelOpen } from "../settings/prefs"
import { t } from "../../shared/i18n"
import { baseName, noteTitle, pathKey, samePath } from "../../shared/lib/paths"
import { anchorFromPoint, type MenuAnchor } from "../../shared/lib/placeMenu"
import { activeReadOnly, useWorkspace, type FileSort, type TreeNode } from "../workspace/store"
import {
  collectMarkdownFiles,
  emptySpace,
  saveSpace,
  spaceFor,
  explain,
  copyPath,
  createEntry,
  deleteEntry,
  duplicateEntry,
  newUntitled,
  openFolder,
  openGlobalSearch,
  openPath,
  openRecent,
  refreshTree,
  revealInTree,
  renameEntry,
  moveEntry,
  reveal,
  setSidebarMode,
  showProperties,
  toggleDirectory,
  toggleFilesView,
  updateFileSort,
} from "../workspace/workspace"
import { FloatingMenu } from "../../shared/ui/FloatingMenu"
import { IconPlus, IconRefresh } from "../../shared/ui/icons"
import { IconAi } from "../editor/toolbarIcons"
import { useFavorites } from "../workspace/favorites"
import { Backlinks, ownerOf, PanelIcon, WorkspaceItems } from "./WorkspaceItems"
import { SearchPanel } from "./SearchPanel"
import { IconTipButton, TipButton } from "../../shared/ui/Tip"

function useDoc(id: string | null) {
  const text = useSyncExternalStore(
    (listener) => documents.subscribe(listener),
    () => documents.get(id)?.text ?? "",
    () => "",
  )
  const line = useSyncExternalStore(
    (listener) => documents.subscribe(listener),
    () => documents.get(id)?.cursorLine ?? 1,
    () => 1,
  )
  return { text, line }
}

function FolderIcon() {
  return (
    <svg aria-hidden="true" className="tree-icon is-folder" viewBox="0 0 16 16">
      <path
        d="M1.6 4.1c0-.7.5-1.2 1.2-1.2h3l1.2 1.2h6.2c.7 0 1.2.5 1.2 1.2v6.8c0 .7-.5 1.2-1.2 1.2H2.8c-.7 0-1.2-.5-1.2-1.2V4.1z"
        fill="currentColor"
      />
    </svg>
  )
}

function TwistIcon({ open }: { open: boolean }) {
  return (
    <svg aria-hidden="true" className={open ? "twist-icon is-open" : "twist-icon"} viewBox="0 0 10 10">
      <path d="M3.2 1.6 7.4 5 3.2 8.4z" fill="currentColor" />
    </svg>
  )
}

function IconTreeView() {
  return (
    <svg aria-hidden="true" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.6" viewBox="0 0 16 16">
      <path d="M4 3.5v9" />
      <path d="M4 5.5h6" />
      <path d="M4 8.5h8" />
      <path d="M4 11.5h5" />
    </svg>
  )
}

function IconListView() {
  return (
    <svg aria-hidden="true" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="1.6" viewBox="0 0 16 16">
      <path d="M3.5 4.5h9M3.5 8h9M3.5 11.5h9" />
    </svg>
  )
}

function IconClose() {
  return (
    <svg aria-hidden="true" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="1.7" viewBox="0 0 16 16">
      <circle cx="8" cy="8" r="5.2" />
      <path d="m5.8 5.8 4.4 4.4M10.2 5.8l-4.4 4.4" />
    </svg>
  )
}

function IconSortFolders() {
  return (
    <svg aria-hidden="true" fill="none" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.5" viewBox="0 0 16 16">
      <path d="M2.5 4.2h3.2l1.1 1.1h6.7v6.5H2.5V4.2z" />
    </svg>
  )
}

function IconSortReverse() {
  return (
    <svg aria-hidden="true" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" viewBox="0 0 16 16">
      <path d="M8 12.5V3.5" />
      <path d="m5.2 6.2 2.8-2.7 2.8 2.7" />
    </svg>
  )
}

function IconSortName() {
  return (
    <svg aria-hidden="true" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="1.5" viewBox="0 0 16 16">
      <path d="M4.2 11.5 8 3.8l3.8 7.7" />
      <path d="M5.4 9h5.2" />
      <path d="M11.8 12.2v-2.4" />
      <path d="m10.8 10.8 1 1 1-1" />
    </svg>
  )
}

function IconSortTitle() {
  return (
    <svg aria-hidden="true" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="1.5" viewBox="0 0 16 16">
      <path d="M3.5 4.2h9" />
      <path d="M8 4.2v7.6" />
      <path d="M11.8 12.2v-2.4" />
      <path d="m10.8 10.8 1 1 1-1" />
    </svg>
  )
}

type NodeMenu = { path: string; isDir: boolean; anchor: MenuAnchor }

function isDirtyPath(dirtyPaths: ReadonlySet<string>, path: string) {
  return dirtyPaths.size > 0 && dirtyPaths.has(pathKey(path))
}

const fileOrder = new Intl.Collator(undefined, { sensitivity: "base", numeric: true })

function sortLabel(node: TreeNode, key: FileSort["key"]) {
  if (key === "title" && !node.isDir) return noteTitle(node.path, node.name)
  return node.name
}

function sortNodes(nodes: TreeNode[], sort: FileSort): TreeNode[] {
  return [...nodes].sort((left, right) => {
    if (sort.foldersFirst && left.isDir !== right.isDir) return left.isDir ? -1 : 1
    const cmp = fileOrder.compare(sortLabel(left, sort.key), sortLabel(right, sort.key))
    return sort.reverse ? -cmp : cmp
  })
}

function sortNotes(notes: { name: string; path: string }[], sort: FileSort) {
  return [...notes].sort((left, right) => {
    const leftLabel = sort.key === "title" ? noteTitle(left.path, left.name) : left.name
    const rightLabel = sort.key === "title" ? noteTitle(right.path, right.name) : right.name
    const cmp = fileOrder.compare(leftLabel, rightLabel)
    return sort.reverse ? -cmp : cmp
  })
}

// The cache lives only as long as the open document.
const outlines = new WeakMap<NonNullable<ReturnType<typeof documents.get>>, { folded: Set<string>; scroll: number; current?: string }>()

function navigateOutline(event: ReactKeyboardEvent<HTMLDivElement>) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.nativeEvent.isComposing) return
  const row = event.target instanceof Element && event.target.closest<HTMLElement>(".outline-row")
  if (!row) return
  const toggle = row.querySelector<HTMLButtonElement>(".outline-twist")
  const expanded = toggle?.getAttribute("aria-expanded") === "true"
  let target: Element | null = null
  switch (event.key) {
    case "ArrowUp": target = row.previousElementSibling; break
    case "ArrowDown": target = row.nextElementSibling; break
    case "Home": target = event.currentTarget.firstElementChild; break
    case "End": target = event.currentTarget.lastElementChild; break
    case "ArrowRight":
      if (expanded) target = row.nextElementSibling
      else toggle?.click()
      break
    case "ArrowLeft":
      if (expanded) toggle?.click()
      else {
        target = row.previousElementSibling
        while (target && Number(target.getAttribute("data-level")) >= Number(row.dataset.level)) {
          target = target.previousElementSibling
        }
      }
      break
    default: return
  }
  event.preventDefault()
  target?.querySelector<HTMLButtonElement>(".outline-item")?.focus()
}

function OutlinePanel({
  docId,
  documentName,
  onJump,
}: {
  docId: string | null
  documentName: string
  onJump: (heading: AnchoredHeading) => void
}) {
  const { text, line } = useDoc(docId)
  const { headings, sections } = useMemo(() => parseOutline(text), [text])
  // Only indent for actual ancestors, even when the document skips heading levels.
  const depths = useMemo(() => {
    const ancestors: number[] = []
    return headings.map(({ level }) => {
      while (ancestors.length && ancestors[ancestors.length - 1] >= level) ancestors.pop()
      ancestors.push(level)
      return ancestors.length - 1
    })
  }, [headings])
  const busy = useAiSession((state) => state.busy)
  const readOnly = useWorkspace(activeReadOnly)
  const currentHeading = [...headings].reverse().find((heading) => heading.line <= line)
  const current = currentHeading?.pos
  const outline = useRef<HTMLDivElement>(null)
  const doc = documents.get(docId)
  const saved = useMemo(() => {
    const state = doc && outlines.get(doc)
    return state ?? { folded: new Set<string>(), scroll: 0, current: undefined }
  }, [doc])
  const [folds, setFolds] = useState(saved.folded)
  const [browsing, setBrowsing] = useState(false)
  useLayoutEffect(() => {
    if (!doc) return
    outlines.set(doc, saved)
    if (outline.current) outline.current.scrollTop = saved.scroll
  }, [doc, saved])
  useLayoutEffect(() => {
    const slug = currentHeading?.slug
    const node = outline.current
    if (!node || browsing || slug === saved.current) return
    saved.current = slug
    const row = node.querySelector<HTMLElement>(".outline-row.is-current")
    if (!row) return
    const rect = row.getBoundingClientRect()
    const viewport = node.getBoundingClientRect()
    if (rect.top < viewport.top || rect.bottom > viewport.bottom) row.scrollIntoView({ block: "nearest" })
  }, [currentHeading?.slug, saved, browsing])
  const collapsedSet = useMemo(() => new Set(
    headings.filter(heading => folds.has(heading.slug)).map(heading => heading.pos),
  ), [headings, folds])

  if (headings.length === 0) {
    return (
      <div className="outline">
        <p className="muted">{t("emptyOutline")}</p>
      </div>
    )
  }

  return (
    <div className="outline" ref={outline} onKeyDown={navigateOutline}
      onMouseEnter={() => setBrowsing(true)}
      onMouseLeave={event => setBrowsing(event.currentTarget.contains(document.activeElement))}
      onFocus={() => setBrowsing(true)}
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setBrowsing(event.currentTarget.matches(":hover"))
      }}
      onScroll={event => { saved.scroll = event.currentTarget.scrollTop }}>
      {headings.map((heading, index) => {
        if (!outlineIsVisible(headings, index, collapsedSet)) return null
        const foldable = outlineHasChildren(headings, index)
        const folded = folds.has(heading.slug)
        const bounds = sections.get(heading.slug)
        const range = bounds ? sectionBody(text, bounds) : null
        const reason = readOnly ? t("aiReadOnlyTarget")
          : busy ? t("aiStreaming")
          : !range ? t("aiSectionEmpty")
          : range.to - range.from > CONTEXT_CHAR_LIMIT ? t("aiSectionTooLong")
          : null
        const actionLabel = t("aiEditSection").replace("{title}", () => heading.text)
        return (
          <div
            className={heading.pos === current ? "outline-row is-current" : "outline-row"}
            data-level={heading.level}
            key={`${heading.pos}-${heading.text}`}
            style={{ paddingLeft: 3 + depths[index] * 12 }}
          >
            {foldable && (
              <button
                aria-label={folded ? t("outlineExpand") : t("outlineCollapse")}
                className="outline-twist"
                data-tip={folded ? t("outlineExpand") : t("outlineCollapse")}
                aria-expanded={!folded}
                onClick={() => {
                  const next = new Set(folds)
                  if (folded) next.delete(heading.slug)
                  else next.add(heading.slug)
                  saved.folded = next
                  setFolds(next)
                }}
                type="button"
              >
                <TwistIcon open={!folded} />
              </button>
            )}
            <button aria-current={heading.pos === current ? "location" : undefined} className="outline-item" onClick={() => onJump(heading)} type="button">
              {heading.text}
            </button>
            {bounds ? (
              <button
                aria-label={reason ? `${actionLabel}. ${reason}` : actionLabel}
                aria-disabled={Boolean(reason)}
                className="outline-ai"
                data-tip={reason ?? actionLabel}
                type="button"
                onClick={() => {
                  if (reason || !range || useAiSession.getState().busy) return
                  const snapshot = editorSnapshot(range)
                  if (!snapshot.source || snapshot.source.id !== docId || snapshot.document !== text) {
                    useWorkspace.getState().setToast(t("aiSourceUnavailable"))
                    return
                  }
                  snapshot.source.chapter = { title: heading.text, documentName }
                  onJump(heading)
                  useAiSession.getState().stageChapter(snapshot)
                  setAiPanelOpen(true)
                }}
              >
                <IconAi />
              </button>
            ) : null}
          </div>
        )
      })}
    </div>
  )
}

function navigateFiles(event: ReactKeyboardEvent<HTMLDivElement>) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.nativeEvent.isComposing) return
  const current = event.target
  if (!(current instanceof HTMLButtonElement) || !current.matches(".tree-main")) return
  const path = current.dataset.path
  if (!path) return
  const rows = [...event.currentTarget.querySelectorAll<HTMLButtonElement>(".tree-main")]
  const index = rows.indexOf(current)
  const expanded = current.getAttribute("aria-expanded")
  const node = current.closest(".tree-node")
  let target: HTMLButtonElement | undefined
  if (isImage(path) && current.dataset.directory !== "true" && event.key === "Delete") return
  switch (event.key) {
    case "ArrowUp": target = rows[index - 1]; break
    case "ArrowDown": target = rows[index + 1]; break
    case "Home": target = rows[0]; break
    case "End": target = rows.at(-1); break
    case "ArrowRight":
      if (expanded === "false") current.click()
      else if (expanded === "true" && node?.contains(rows[index + 1] ?? null)) target = rows[index + 1]
      break
    case "ArrowLeft":
      if (expanded === "true") current.click()
      else target = node?.parentElement?.closest(".tree-node")?.querySelector<HTMLButtonElement>(".tree-main") ?? undefined
      break
    case "F2": if (!event.repeat) void renameEntry(path, current.dataset.directory === "true"); break
    case "Delete": if (!event.repeat) void deleteEntry(path); break
    default: return
  }
  event.preventDefault()
  target?.focus({ preventScroll: true })
  target?.scrollIntoView({ block: "nearest" })
}


const RECENT_FOLDER_LIMIT = 5

function NewFileItems({ parent, close }: { parent: string | null; close: () => void }) {
  function create(txt: boolean) {
    close()
    if (parent) void createEntry(parent, false, txt)
    else newUntitled()
  }

  return <>
    <button className="new-file-item" type="button" onClick={() => create(false)}>
      <span>{t("newFile")}</span><span className="file-format-label">Markdown</span>
    </button>
    {parent && <button className="new-file-item" type="button" onClick={() => create(true)}>
      <span>{t("newTxt")}</span><span className="file-format-label">TXT</span>
    </button>}
  </>
}

export function Sidebar({ onJump, width }: { onJump: (heading: AnchoredHeading) => void; width: number }) {
  const root = useWorkspace((state) => state.root)
  const tree = useWorkspace((state) => state.tree)
  const [reference, setReference] = useState<string | null>(null)
  useEffect(() => setReference(null), [root])
  const spaces = useWorkspace(state => state.spaces)

  const recent = useWorkspace((state) => state.recentRoots).filter(path => !spaces.some(s => s.pinned && samePath(path, s.root))).slice(0, RECENT_FOLDER_LIMIT)
  const mode = useWorkspace((state) => state.sidebarMode)
  const showImages = useWorkspace(state => state.showImages)
  const filesView = useWorkspace((state) => state.filesView)
  const fileSort = useWorkspace((state) => state.fileSort)
  const active = useWorkspace((state) => state.tabs.find((tab) => tab.id === state.activeId) ?? null)
  const dirty = useWorkspace((state) => state.dirty)
  const tabs = useWorkspace((state) => state.tabs)
  const dirtyPaths = useMemo(() => {
    const paths = new Set<string>()
    for (const tab of tabs) {
      if (tab.path && dirty[tab.id]) paths.add(pathKey(tab.path))
    }
    return paths.size ? paths : cleanPaths
  }, [tabs, dirty])
  const [menu, setMenu] = useState<NodeMenu | { background: true; anchor: MenuAnchor } | null>(null)
  const expanded = useWorkspace(state => state.expanded)
  const treeOptions = useMemo(() => ({ fileSort, showImages, expanded }), [fileSort, showImages, expanded])
  const [follow, setFollow] = useState(() => localStorage.getItem("vialo.follow") !== "off")
  const [locate, setLocate] = useState(0)
  const pendingLocate = useRef(false)
  const panel = useRef<HTMLDivElement>(null)
  const [footerOpen, setFooterOpen] = useState(false)
  const saved = useFavorites(footerOpen ? root : null).paths
  const [flatNotes, setFlatNotes] = useState<{ name: string; path: string }[]>([])
  const visibleNodes = useMemo(() => filesView === "tree" && tree?.children
    ? sortNodes(tree.children.filter(node => showImages || node.isDir || !isImage(node.path)), fileSort)
    : [], [filesView, tree, showImages, fileSort])
  const sortedNotes = useMemo(() => sortNotes(flatNotes, fileSort), [flatNotes, fileSort])
  const [listBusy, setListBusy] = useState(false)
  const wrap = useRef<HTMLDivElement>(null)
  const lastView = useRef<{ path: string | null; root: string | null; kind: string; scroll: number } | null>(null)
  const path = active?.path ?? null
  const dotSlash = useWorkspace(state => state.imageDotSlash)
  const link = menu && "path" in menu && !menu.isDir ? linkForClipboard(path, menu.path, dotSlash) : null
  const treeReady = !!tree && (filesView === "tree" || flatNotes.length > 0)

  useLayoutEffect(() => {
    const container = wrap.current
    if (!container || !root || !treeReady || listBusy) return
    const saved = lastView.current
    let cancelled = false
    let frame = 0
    let positioned = false
    const manual = pendingLocate.current
    pendingLocate.current = false
    if (!manual && !follow) return
    if (!manual && saved && saved.path === path && saved.root === root && saved.kind === filesView) {
      container.scrollTop = saved.scroll
      positioned = true
    } else if (path) {
      void revealInTree(path, () => cancelled).then(() => {
        if (cancelled) return
        frame = requestAnimationFrame(() => {
          positioned = true
          container.querySelector(".tree-item.is-active")?.scrollIntoView({ block: "nearest" })
        })
      })
    }
    return () => {
      cancelled = true
      cancelAnimationFrame(frame)
      lastView.current = positioned || !path ? { path, root, kind: filesView, scroll: container.scrollTop } : null
    }
  }, [root, path, filesView, mode, treeReady, listBusy, follow, locate])

  useEffect(() => {
    if (!footerOpen) return
    const el = panel.current!
    const trigger = el.closest("aside")?.querySelector<HTMLButtonElement>(".footer-folder")
    const buttons = () => Array.from(el.querySelectorAll<HTMLButtonElement>("button:enabled"))
    const first = el.querySelector<HTMLButtonElement>("[aria-current]") ?? el.querySelector<HTMLButtonElement>(".folder-recent") ?? buttons()[0]
    first?.focus({ preventScroll: true })
    first?.scrollIntoView?.({ block: "nearest" })
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault()
        setFooterOpen(false)
        trigger?.focus()
        return
      }
      if (event.altKey || event.ctrlKey || event.metaKey || !el.contains(event.target as Node)) return
      const vertical = event.key === "ArrowUp" || event.key === "ArrowDown"
      const all = buttons().filter(button => !vertical || !button.classList.contains("space-pin"))
      const active = vertical ? document.activeElement?.closest(".space-row")?.querySelector(".folder-recent") : null
      const index = all.indexOf((active ?? document.activeElement) as HTMLButtonElement)
      const next = event.key === "Home" ? 0 : event.key === "End" ? all.length - 1 :
        event.key === "ArrowDown" || event.key === "ArrowRight" ? index + 1 :
        event.key === "ArrowUp" || event.key === "ArrowLeft" ? index - 1 : null
      if (next !== null) {
        event.preventDefault()
        all[(next + all.length) % all.length]?.focus()
      } else if (event.key === "Tab" && index === (event.shiftKey ? 0 : all.length - 1)) {
        setFooterOpen(false)
        trigger?.focus()
      }
    }
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target
      if (!(target instanceof Element)) return
      if (target.closest(".folder-panel, .folder-panel-backdrop, .footer-folder")) return
      setFooterOpen(false)
    }
    window.addEventListener("keydown", onKey)
    window.addEventListener("pointerdown", onPointerDown, true)
    return () => {
      window.removeEventListener("keydown", onKey)
      window.removeEventListener("pointerdown", onPointerDown, true)
    }
  }, [footerOpen])

  useEffect(() => {
    if (!root || mode !== "files" || filesView !== "list") {
      setFlatNotes([])
      setListBusy(false)
      return
    }
    let cancelled = false
    setListBusy(true)
    void collectMarkdownFiles(root, true, showImages, () => cancelled)
      .then((notes) => {
        if (!cancelled) {
          setFlatNotes(notes)
          setListBusy(false)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFlatNotes([])
          setListBusy(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [root, mode, filesView, tree, showImages])

  function openNodeMenu(path: string, isDir: boolean, event: ReactMouseEvent) {
    event.preventDefault()
    event.stopPropagation()
    setMenu({ path, isDir, anchor: anchorFromPoint(event.clientX, event.clientY) })
  }

  return (
    <aside className="sidebar" id="sidebar-panel" style={{ width }}>
      <div className="sidebar-tabs">
        <button
          aria-pressed={mode === "files"}
          className={mode === "files" ? "is-on" : ""}
          onClick={() => setSidebarMode("files")}
          type="button"
        >
          {t("files")}
        </button>
        <button
          aria-pressed={mode === "search"}
          className={mode === "search" ? "is-on" : ""}
          onClick={() => setSidebarMode("search")}
          type="button"
        >
          {t("search")}
        </button>
        <button
          aria-pressed={mode === "outline"}
          className={mode === "outline" ? "is-on" : ""}
          onClick={() => setSidebarMode("outline")}
          type="button"
        >
          {t("outline")}
        </button>
      </div>

      {mode === "search" ? (
        <SearchPanel />
      ) : mode === "outline" ? (
        <OutlinePanel key={active?.id} docId={isPlain(active?.path ?? active?.recoveredFrom) ? null : active?.id ?? null} documentName={active?.id === GUIDE_ID ? t("markdownGuide") : noteTitle(active?.path ?? active?.recoveredFrom ?? null, t("untitled"))} onJump={onJump} />
      ) : (
        <div
          className="tree-wrap"
          onPointerDown={event => startImageDrag(event, moveEntry, dockFile)}
          ref={wrap}
          onKeyDown={navigateFiles}
          onContextMenu={(event) => {
            if (event.defaultPrevented || (event.target as Element).closest(".recent-item")) return
            event.preventDefault()
            event.stopPropagation()
            setMenu({ background: true, anchor: anchorFromPoint(event.clientX, event.clientY) })
          }}
        >
          {root && tree ? (
            filesView === "list" ? (
              listBusy ? (
                <p className="muted">{t("loading")}</p>
              ) : flatNotes.length ? (
                sortedNotes.map((note) => {
                  const activeNote = !!active?.path && samePath(active.path, note.path)
                  const dirty = isDirtyPath(dirtyPaths, note.path)
                  return (
                    <div
                      className="tree-row"
                      key={note.path}
                      onContextMenu={(event) => openNodeMenu(note.path, false, event)}
                      style={{ paddingLeft: 10 }}
                    >
                      <div className={activeNote ? "tree-item is-active" : "tree-item"}>
                        <button className="tree-main" data-path={note.path} data-tip={note.path} data-tip-overflow=".tree-name" onClick={() => void openPath(note.path)} type="button">
                          <FileIcon path={note.path} />
                          <span className="tree-name">{noteTitle(note.path, note.name)}</span>
                          {dirty ? <i className="tree-dirty" data-tip={t("unsaved")} /> : null}
                        </button>
                      </div>
                    </div>
                  )
                })
              ) : (
                <p className="muted">{t("emptyNotes")}</p>
              )
            ) : (
              <>
                <div className="tree-root">
                  <FolderIcon />
                  <span>{baseName(root)}</span>
                </div>
                {visibleNodes.length > 0 ? (
                  visibleNodes.map((node, index, list) => (
                    <TreeRow
                      options={treeOptions}
                      activePath={path && pathStartsWith(path, node.path) ? path : null}
                      depth={1}
                      dirtyPaths={dirtyPaths}
                      guides={rootGuides}
                      isLast={index === list.length - 1}
                      key={node.path}
                      node={node}
                      onMenu={setMenu}
                    />
                  ))
                ) : (
                  <p className="muted">{t("emptyFolder")}</p>
                )}
              </>
            )
          ) : (
            <div className="recent">
              {spaces.some(s => s.pinned) && <p className="muted">{t("spacesTitle")}</p>}
              {spaces.filter(s => s.pinned && !ownerOf(spaces,s.root)).map(space => (
                <button className="recent-item" key={space.id} onClick={() => void openRecent(space.root)} type="button">
                  <strong>{baseName(space.root) || space.root}</strong>
                  <span>{space.root}</span>
                </button>
              ))}
              <p className="muted">{t("recent")}</p>
              {recent.map((path) => (
                <button className="recent-item" key={path} onClick={() => void openRecent(path)} type="button">
                  <strong>{baseName(path)}</strong>
                  <span>{path}</span>
                </button>
              ))}
              {!recent.length ? <p className="recent-empty">{t("emptyRecentFolders")}</p> : null}
            </div>
          )}
        </div>
      )}

      {root && reference && pathStartsWith(reference, root) && <Backlinks key={reference} root={root} path={reference} close={() => setReference(null)} />}
      <div className="sidebar-footer">
        <div className="footer-side is-left">
          <IconTipButton
            onClick={() => {
              if (!root) {
                newUntitled()
                return
              }
              void createEntry(root, false)
            }}
            tip={t("newFile")}
          >
            <IconPlus />
          </IconTipButton>
        </div>
        <TipButton
          className="footer-folder"
          aria-expanded={footerOpen}
          aria-controls={footerOpen ? "workspace-panel" : undefined}
          tipEnabled={!footerOpen}
          onClick={() => {
            if (!root && !spaces.some(s => s.pinned)) {
              void openFolder()
              return
            }
            setFooterOpen((open) => !open)
          }}
          tip={root || spaces.some(s => s.pinned) ? t("folderPanelOps") : t("openFolder")}
        >
          {root ? baseName(root) : t("openFolder")}
        </TipButton>
        <div className="footer-side is-right">
          <IconTipButton
            className={filesView === "list" ? "is-on" : undefined}
            onClick={toggleFilesView}
            tip={filesView === "tree" ? t("viewList") : t("viewTree")}
          >
            {filesView === "tree" ? <IconListView /> : <IconTreeView />}
          </IconTipButton>
        </div>
      </div>

      {menu && "background" in menu ? (
        <FloatingMenu anchor={menu.anchor} minWidth={210} onClose={() => setMenu(null)} prefer="below">
          <NewFileItems parent={root} close={() => setMenu(null)} />
          {root && (
            <button type="button" onClick={() => {
              setMenu(null)
              void createEntry(root, true)
            }}>{t("newFolder")}</button>
          )}
          <div className="menu-sep" />
          {root && (
            <>
              <button type="button" onClick={() => { setMenu(null); void refreshTree() }}>{t("refresh")}</button>
              <button type="button" onClick={() => { setMenu(null); void reveal(root) }}>{t("revealLocation")}</button>
              <button type="button" onClick={() => { setMenu(null); void copyPath(root) }}>{t("copyPath")}</button>
              <div className="menu-sep" />
            </>
          )}
          <button type="button" onClick={() => { setMenu(null); void openFolder() }}>{t("openFolderEllipsis")}</button>
        </FloatingMenu>
      ) : menu ? (
        <FloatingMenu anchor={menu.anchor} minWidth={210} onClose={() => setMenu(null)} prefer="below">
          {menu.isDir ? (
            <>
              <NewFileItems parent={menu.path} close={() => setMenu(null)} />
              <button type="button" onClick={() => { setMenu(null); void createEntry(menu.path, true) }}>{t("newFolder")}</button>
              {root && spaceFor(root)?.pinned && !samePath(menu.path,root) && !spaceFor(menu.path)?.pinned &&
                <button type="button" onClick={() => {
                  setMenu(null)
                  void saveSpace({ ...(spaceFor(menu.path) ?? emptySpace(menu.path)), pinned: true })
                    .catch(error => useWorkspace.getState().setToast(explain(error)))
                }}>{t("pinShortcut")}</button>}
            </>
          ) : (
            <>
              <button type="button" onClick={() => { setMenu(null); void openPath(menu.path) }}>{t("openItem")}</button>
              {usePanes.getState().groups.length<4&&<button type="button" onClick={()=>{setMenu(null);void splitPath(menu.path)}}>{t("paneSplit")}</button>}
              {!isPlain(menu.path) && (
                <button type="button" onClick={() => { setReference(menu.path); setMenu(null) }}>{t("viewLinks")}</button>
              )}
            </>
          )}
          <button type="button" onClick={() => { setMenu(null); void reveal(menu.path) }}>{t("revealLocation")}</button>
          <div className="menu-sep" />
          <button type="button" onClick={() => { setMenu(null); void renameEntry(menu.path, menu.isDir) }}>{t("rename")}</button>
          {!menu.isDir && !isImage(menu.path) && (
            <button type="button" onClick={() => { setMenu(null); void duplicateEntry(menu.path) }}>{t("duplicate")}</button>
          )}
          <button type="button" onClick={() => { setMenu(null); void showProperties(menu.path) }}>{t("properties")}</button>
          <div className="menu-sep" />
          <button type="button" onClick={() => { setMenu(null); void copyPath(menu.path) }}>{t("copyPath")}</button>
          {root && pathStartsWith(menu.path, root) && <button type="button" onClick={() => {
            setMenu(null)
            void copyPath(workspacePath(root, menu.path)!)
          }}>{t("copyRelativePath")}</button>}
          {link && <button type="button" onClick={() => {
            setMenu(null)
            void copyPath(link, t("aiCopied"))
          }}>{t("copyMarkdownLink")}</button>}
          {(menu.isDir || !isImage(menu.path)) && (
            <>
              <div className="menu-sep" />
              <button type="button" className="danger" onClick={() => { setMenu(null); void deleteEntry(menu.path) }}>{t("delete")}</button>
            </>
          )}
        </FloatingMenu>
      ) : null}

      {footerOpen ? (
        <>
          <button
            aria-label={t("cancel")}
            className="folder-panel-backdrop" tabIndex={-1}
            onClick={() => setFooterOpen(false)}
            type="button"
          />
          <div ref={panel} id="workspace-panel" role="region" aria-label={t("folderPanelOps")}
            className="menu folder-panel folder-panel-dock origin-bottom">
            <div className="folder-panel-head">
              <strong>{t("folderPanelOps")}</strong>
              <TipButton tip={t("close")} className="folder-panel-close" onClick={() => {
                panel.current?.closest("aside")?.querySelector<HTMLButtonElement>(".footer-folder")?.focus()
                setFooterOpen(false)
              }}><IconClose /></TipButton>
            </div>
            <div className="folder-choices">
              <WorkspaceItems root={root} recent={recent} saved={saved} close={() => setFooterOpen(false)} />
            </div>
            <button className="folder-open" type="button" onClick={() => { setFooterOpen(false); void openFolder() }}>
              <PanelIcon name="open" />{t("openFolderEllipsis")}
            </button>
            <div className="folder-tools" role="group" aria-label={t("folderActions")}>
              <TipButton tip={t("createFile")} disabled={!root} onClick={() => {
                setFooterOpen(false)
                if (root) void createEntry(root, false)
              }}><PanelIcon name="new" /></TipButton>
              <TipButton tip={t("search")} disabled={!root} onClick={() => { setFooterOpen(false); openGlobalSearch() }}>
                <PanelIcon name="search" />
              </TipButton>
              <TipButton tip={t("reveal")} disabled={!root} onClick={() => {
                setFooterOpen(false)
                if (root) void reveal(root)
              }}><PanelIcon name="reveal" /></TipButton>
              <TipButton tip={t("refresh")} disabled={!root} onClick={() => {
                void refreshTree().catch(error => useWorkspace.getState().setToast(explain(error)))
              }}><IconRefresh /></TipButton>
              <TipButton tip={t("locateFile")} disabled={!path || !root || !pathStartsWith(path, root)} onClick={() => {
                setFooterOpen(false)
                setSidebarMode("files")
                pendingLocate.current = true
                setLocate(n => n + 1)
              }}><PanelIcon name="locate" /></TipButton>
            </div>
            <button type="button" role="switch" aria-checked={follow} className="folder-follow" onClick={() => {
              setFollow(!follow)
              storePreference("vialo.follow", follow ? "off" : "on")
            }}><span>{t("followFile")}</span><i aria-hidden="true" /></button>
            <div className="folder-panel-sort">
              <span>{t("folderPanelSort")}</span>
              <div className="folder-panel-sort-icons">
                <TipButton
                  aria-pressed={fileSort.foldersFirst}
                  onClick={() => updateFileSort((prev) => ({ ...prev, foldersFirst: !prev.foldersFirst }))}
                  tip={t("sortFoldersFirst")}
                >
                  <IconSortFolders />
                </TipButton>
                <TipButton
                  aria-pressed={fileSort.reverse}
                  onClick={() => updateFileSort((prev) => ({ ...prev, reverse: !prev.reverse }))}
                  tip={t("sortReverse")}
                >
                  <IconSortReverse />
                </TipButton>
                <TipButton
                  aria-pressed={fileSort.key === "name"}
                  onClick={() => updateFileSort((prev) => ({ ...prev, key: "name" }))}
                  tip={t("sortByName")}
                >
                  <IconSortName />
                </TipButton>
                <TipButton
                  aria-pressed={fileSort.key === "title"}
                  onClick={() => updateFileSort((prev) => ({ ...prev, key: "title" }))}
                  tip={t("sortByTitle")}
                >
                  <IconSortTitle />
                </TipButton>
              </div>
            </div>
          </div>
        </>
      ) : null}
    </aside>
  )
}

const cleanPaths = new Set<string>()
const rootGuides: boolean[] = []
const TreeRow = memo(function TreeRow({
  options,
  node,
  depth,
  activePath,
  dirtyPaths,
  guides,
  isLast,
  onMenu,
}: {
  options: { fileSort: FileSort; showImages: boolean; expanded: Record<string, boolean> }
  node: TreeNode
  depth: number
  activePath: string | null
  dirtyPaths: ReadonlySet<string>
  guides: boolean[]
  isLast: boolean
  onMenu: (menu: NodeMenu) => void
}) {
  const { fileSort, showImages } = options
  const expanded = options.expanded[node.path]
  const active = !!activePath && samePath(activePath, node.path)
  const dirty = !node.isDir && isDirtyPath(dirtyPaths, node.path)
  const children = useMemo(() => node.children
    ? sortNodes(node.children.filter(child => showImages || child.isDir || !isImage(child.path)), fileSort)
    : [], [node.children, fileSort, showImages])
  const canExpand = node.isDir && node.children !== null ? children.length > 0 : node.isDir && node.children === null
  return (
    <div className="tree-node">
      <div
        className="tree-row"
        onContextMenu={(event) => {
          event.preventDefault()
          onMenu({ path: node.path, isDir: node.isDir, anchor: anchorFromPoint(event.clientX, event.clientY) })
        }}
      >
        <span className="tree-guides" aria-hidden="true">
          {guides.map((continues, index) => (
            <span className={continues ? "tree-indent has-line" : "tree-indent"} key={`g-${index}`} />
          ))}
          {depth > 0 ? <span className={isLast ? "tree-indent is-last" : "tree-indent is-middle"} /> : null}
        </span>
        <div className={active ? "tree-item is-active" : "tree-item"}>
          {canExpand ? (
            <button className="twist" aria-label={node.name} aria-expanded={!!expanded} tabIndex={-1} onClick={() => void toggleDirectory(node)} type="button">
              <TwistIcon open={!!expanded} />
            </button>
          ) : (
            <span className="twist is-empty" />
          )}
          <button
            className="tree-main"
            data-path={node.path} data-tip={node.path}
            data-directory={node.isDir}
            aria-expanded={canExpand ? !!expanded : undefined}
            data-tip-overflow=".tree-name"
            onClick={() => (node.isDir ? (canExpand ? void toggleDirectory(node) : undefined) : void openPath(node.path))}
            type="button"
          >
            {node.isDir ? <FolderIcon /> : <FileIcon path={node.path} />}
            <span className="tree-name">{node.isDir ? node.name : noteTitle(node.path, node.name)}</span>
            {dirty ? <i className="tree-dirty" data-tip={t("unsaved")} /> : null}
          </button>
        </div>
      </div>
      {canExpand && expanded
        ? children.map((child, index) => (
            <TreeRow options={options}
              activePath={activePath && pathStartsWith(activePath, child.path) ? activePath : null}
              depth={depth + 1}
              dirtyPaths={dirtyPaths}
              guides={[...guides, !isLast]}
              isLast={index === children.length - 1}
              key={child.path}
              node={child}
              onMenu={onMenu}
            />
          ))
        : null}
    </div>
  )
})
