import { useEffect, useMemo, useState, useSyncExternalStore } from "react"
import { documents } from "../docs"
import { extractOutline, outlineHasChildren, outlineIsVisible } from "../editor/outline"
import { t } from "../i18n"
import { baseName, noteTitle, samePath } from "../lib/paths"
import { rectFromEvent, type MenuAnchor } from "../lib/placeMenu"
import { useWorkspace, type TreeNode } from "../store"
import {
  collectMarkdownFiles,
  createEntry,
  deleteEntry,
  openFolder,
  openPath,
  openRecent,
  refreshTree,
  renameEntry,
  reveal,
  toggleDirectory,
  toggleFilesView,
} from "../workspace"
import { FloatingMenu } from "./FloatingMenu"
import { SearchPanel } from "./SearchPanel"
import { TipButton } from "./Tip"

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
    <svg aria-hidden="true" className="tree-icon" viewBox="0 0 16 16">
      <path d="M2.5 3.5h4l1.2 1.4H13.5v7.6H2.5z" fill="none" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  )
}

function FileIcon() {
  return (
    <svg aria-hidden="true" className="tree-icon" viewBox="0 0 16 16">
      <path d="M4.5 2.5h5l2 2v9H4.5z" fill="none" stroke="currentColor" strokeWidth="1.2" />
      <path d="M9.5 2.5v2h2" fill="none" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  )
}

function IconPlus() {
  return (
    <svg aria-hidden="true" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" viewBox="0 0 16 16">
      <path d="M8 3.5v9M3.5 8h9" />
    </svg>
  )
}

function IconMore() {
  return (
    <svg aria-hidden="true" fill="currentColor" viewBox="0 0 16 16">
      <circle cx="8" cy="3.5" r="1.2" />
      <circle cx="8" cy="8" r="1.2" />
      <circle cx="8" cy="12.5" r="1.2" />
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

type NodeMenu = { path: string; isDir: boolean; anchor: MenuAnchor }

export function Sidebar({ onJump, width }: { onJump: (pos: number) => void; width: number }) {
  const root = useWorkspace((state) => state.root)
  const tree = useWorkspace((state) => state.tree)
  const recent = useWorkspace((state) => state.recentRoots)
  const mode = useWorkspace((state) => state.sidebarMode)
  const filesView = useWorkspace((state) => state.filesView)
  const active = useWorkspace((state) => state.tabs.find((tab) => tab.id === state.activeId) ?? null)
  const { text, line } = useDoc(active?.id ?? null)
  const headings = useMemo(() => extractOutline(text), [text])
  const current = [...headings].reverse().find((heading) => heading.line <= line)?.pos
  const [menu, setMenu] = useState<NodeMenu | null>(null)
  const [footerMenu, setFooterMenu] = useState<MenuAnchor | null>(null)
  const [flatNotes, setFlatNotes] = useState<{ name: string; path: string }[]>([])
  const [listBusy, setListBusy] = useState(false)
  const [outlineCollapsed, setOutlineCollapsed] = useState<Record<number, boolean>>({})

  useEffect(() => {
    if (!root || mode !== "files" || filesView !== "list") {
      setFlatNotes([])
      setListBusy(false)
      return
    }
    let cancelled = false
    setListBusy(true)
    void collectMarkdownFiles(root)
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
  }, [root, mode, filesView, tree])

  return (
    <aside className="sidebar" style={{ width }}>
      <div className="sidebar-tabs">
        <button
          className={mode === "files" ? "is-on" : ""}
          onClick={() => useWorkspace.getState().setSidebarMode("files")}
          type="button"
        >
          {t("files")}
        </button>
        <button
          className={mode === "search" ? "is-on" : ""}
          onClick={() => useWorkspace.getState().setSidebarMode("search")}
          type="button"
        >
          {t("search")}
        </button>
        <button
          className={mode === "outline" ? "is-on" : ""}
          onClick={() => useWorkspace.getState().setSidebarMode("outline")}
          type="button"
        >
          {t("outline")}
        </button>
      </div>

      {mode === "search" ? (
        <SearchPanel />
      ) : mode === "outline" ? (
        <div className="outline">
          {headings.length === 0 ? (
            <p className="muted">{t("emptyOutline")}</p>
          ) : (
            headings.map((heading, index) => {
              const collapsedSet = new Set(
                Object.entries(outlineCollapsed)
                  .filter(([, on]) => on)
                  .map(([pos]) => Number(pos)),
              )
              if (!outlineIsVisible(headings, index, collapsedSet)) return null
              const foldable = outlineHasChildren(headings, index)
              const folded = !!outlineCollapsed[heading.pos]
              return (
                <div
                  className={heading.pos === current ? "outline-row is-current" : "outline-row"}
                  key={`${heading.pos}-${heading.text}`}
                  style={{ paddingLeft: 4 + (heading.level - 1) * 12 }}
                >
                  {foldable ? (
                    <button
                      aria-label={folded ? t("outlineExpand") : t("outlineCollapse")}
                      className={folded ? "outline-twist is-folded" : "outline-twist"}
                      onClick={() =>
                        setOutlineCollapsed((state) => ({ ...state, [heading.pos]: !state[heading.pos] }))
                      }
                      type="button"
                    >
                      ▸
                    </button>
                  ) : (
                    <span className="outline-twist-spacer" />
                  )}
                  <button className="outline-item" onClick={() => onJump(heading.pos)} type="button">
                    {heading.text}
                  </button>
                </div>
              )
            })
          )}
        </div>
      ) : (
        <div className="tree-wrap">
          {root && tree ? (
            filesView === "list" ? (
              listBusy ? (
                <p className="muted">{t("loading")}</p>
              ) : flatNotes.length ? (
                flatNotes.map((note) => {
                  const activeNote = !!active?.path && samePath(active.path, note.path)
                  return (
                    <div className={activeNote ? "tree-row is-active" : "tree-row"} key={note.path} style={{ paddingLeft: 10 }}>
                      <button className="tree-main" onClick={() => void openPath(note.path)} type="button">
                        <FileIcon />
                        <span className="tree-name">{noteTitle(note.path, note.name)}</span>
                      </button>
                      <button
                        className="row-more"
                        onClick={(event) => {
                          setMenu({ path: note.path, isDir: false, anchor: rectFromEvent(event.currentTarget) })
                        }}
                        type="button"
                      >
                        ···
                      </button>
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
                {tree.children?.length ? (
                  tree.children.map((node) => (
                    <TreeRow activePath={active?.path ?? null} depth={1} key={node.path} node={node} onMenu={setMenu} />
                  ))
                ) : (
                  <p className="muted">{t("emptyFolder")}</p>
                )}
              </>
            )
          ) : (
            <div className="recent">
              <p className="muted">{t("recent")}</p>
              {recent.map((path) => (
                <button className="recent-item" key={path} onClick={() => void openRecent(path)} type="button">
                  <strong>{baseName(path)}</strong>
                  <span>{path}</span>
                </button>
              ))}
              {!recent.length ? (
                <button className="ghost-link" onClick={() => void openFolder()} type="button">
                  {t("openFolder")}
                </button>
              ) : null}
            </div>
          )}
        </div>
      )}

      <div className="sidebar-footer">
        <div className="footer-side is-left">
          <TipButton
            className="icon-button"
            onClick={() => {
              if (!root) {
                void openFolder()
                return
              }
              void createEntry(root, false)
            }}
            tip={t("newFile")}
          >
            <IconPlus />
          </TipButton>
        </div>
        <TipButton
          className="footer-folder"
          onClick={() => void (root ? refreshTree() : openFolder())}
          tip={root ? t("refresh") : t("openFolder")}
        >
          {root ? baseName(root) : t("openFolder")}
        </TipButton>
        <div className="footer-side is-right">
          <TipButton
            className="icon-button"
            onClick={(event) => setFooterMenu(rectFromEvent(event.currentTarget))}
            tip={t("folderActions")}
          >
            <IconMore />
          </TipButton>
          <TipButton
            className={filesView === "list" ? "icon-button is-on" : "icon-button"}
            onClick={toggleFilesView}
            tip={filesView === "tree" ? t("viewList") : t("viewTree")}
          >
            {filesView === "tree" ? <IconListView /> : <IconTreeView />}
          </TipButton>
        </div>
      </div>

      {menu ? (
        <FloatingMenu anchor={menu.anchor} onClose={() => setMenu(null)} prefer="below">
          {menu.isDir ? (
            <button
              onClick={() => {
                setMenu(null)
                void createEntry(menu.path, false)
              }}
              type="button"
            >
              {t("newFile")}
            </button>
          ) : null}
          {menu.isDir ? (
            <button
              onClick={() => {
                setMenu(null)
                void createEntry(menu.path, true)
              }}
              type="button"
            >
              {t("newFolder")}
            </button>
          ) : null}
          <button
            onClick={() => {
              setMenu(null)
              void renameEntry(menu.path)
            }}
            type="button"
          >
            {t("rename")}
          </button>
          <button
            onClick={() => {
              setMenu(null)
              void reveal(menu.path)
            }}
            type="button"
          >
            {t("reveal")}
          </button>
          <button
            className="danger"
            onClick={() => {
              setMenu(null)
              void deleteEntry(menu.path)
            }}
            type="button"
          >
            {t("delete")}
          </button>
        </FloatingMenu>
      ) : null}

      {footerMenu ? (
        <FloatingMenu anchor={footerMenu} minWidth={200} onClose={() => setFooterMenu(null)} prefer="above">
          <button
            onClick={() => {
              setFooterMenu(null)
              void openFolder()
            }}
            type="button"
          >
            {t("openFolder")}
          </button>
          {root ? (
            <>
              <button
                onClick={() => {
                  setFooterMenu(null)
                  void createEntry(root, false)
                }}
                type="button"
              >
                {t("newFile")}
              </button>
              <button
                onClick={() => {
                  setFooterMenu(null)
                  void createEntry(root, true)
                }}
                type="button"
              >
                {t("newFolder")}
              </button>
              <button
                onClick={() => {
                  setFooterMenu(null)
                  void refreshTree()
                }}
                type="button"
              >
                {t("refresh")}
              </button>
              <button
                onClick={() => {
                  setFooterMenu(null)
                  void reveal(root)
                }}
                type="button"
              >
                {t("reveal")}
              </button>
            </>
          ) : null}
          {recent.length ? (
            <>
              <div className="menu-label">{t("recent")}</div>
              {recent.slice(0, 5).map((path) => (
                <button
                  key={path}
                  onClick={() => {
                    setFooterMenu(null)
                    void openRecent(path)
                  }}
                  type="button"
                >
                  {baseName(path)}
                </button>
              ))}
            </>
          ) : null}
        </FloatingMenu>
      ) : null}
    </aside>
  )
}

function TreeRow({
  node,
  depth,
  activePath,
  onMenu,
}: {
  node: TreeNode
  depth: number
  activePath: string | null
  onMenu: (menu: NodeMenu) => void
}) {
  const expanded = useWorkspace((state) => state.expanded[node.path])
  const active = !!activePath && samePath(activePath, node.path)
  return (
    <div>
      <div className={active ? "tree-row is-active" : "tree-row"} style={{ paddingLeft: 8 + depth * 14 }}>
        <button className="twist" onClick={() => (node.isDir ? void toggleDirectory(node) : openPath(node.path))} type="button">
          {node.isDir ? (expanded ? "▾" : "▸") : ""}
        </button>
        <button className="tree-main" onClick={() => (node.isDir ? void toggleDirectory(node) : openPath(node.path))} type="button">
          {node.isDir ? <FolderIcon /> : <FileIcon />}
          <span className="tree-name">{node.isDir ? node.name : noteTitle(node.path, node.name)}</span>
        </button>
        <button
          className="row-more"
          onClick={(event) => {
            onMenu({ path: node.path, isDir: node.isDir, anchor: rectFromEvent(event.currentTarget) })
          }}
          type="button"
        >
          ···
        </button>
      </div>
      {node.isDir && expanded
        ? node.children?.map((child) => (
            <TreeRow activePath={activePath} depth={depth + 1} key={child.path} node={child} onMenu={onMenu} />
          ))
        : null}
    </div>
  )
}
