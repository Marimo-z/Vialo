import { IconTipButton, TipButton } from "../../shared/ui/Tip"
import { useShortcut } from "../../app/keybindings"
import { animateTabs, landed, type Dock } from "./dock"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { FloatingMenu } from "../../shared/ui/FloatingMenu"
import { rectFromEvent, type MenuAnchor } from "../../shared/lib/placeMenu"
import { FileIcon } from "../../shared/ui/FileIcon"
import { IconChevronRight, IconPlus } from "../../shared/ui/icons"
import { noteTitle, workspacePath, pathKey } from "../../shared/lib/paths"
import { t, type Key } from "../../shared/i18n"
import { useWorkspace } from "./store"
import { loadPaneTab, activateTab, collectMarkdownFiles, newUntitled, openFile, openPath } from "./workspace"
import { collapseGroup, focusGroup, layoutTo, layouts, moveView, usePanes, type Layout } from "./panes"
import { toggleReadOnlyMode } from "../settings/prefs"
import "./panes.css"

const labels: Record<Layout, Key> = {
  single: "paneMerge",
  columns: "paneColumns",
  rows: "paneRows",
  left: "paneLeft",
  right: "paneRight",
  grid: "paneGrid",
}
function Glyph({ kind }: { kind: Layout }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      aria-hidden
    >
      <rect x="2" y="4" width="20" height="16" rx="2" />
      {kind !== "single" && kind !== "rows" && <path d="M12 4v16" />}
      {kind !== "single" && kind !== "columns" && (
        <path d={kind === "left" ? "M12 12h10" : kind === "right" ? "M2 12h10" : "M2 12h20"} />
      )}
    </svg>
  )
}
export function PaneButton({ hidden = false } = {}) {
  const ref = useRef<HTMLSpanElement>(null)
  const shortcut = useShortcut()
  const [anchor, set] = useState<MenuAnchor | null>(null)
  const board = usePanes()
  const preview = useWorkspace((s) => s.splitPreview)
  useEffect(() => {
    const open = () => {
      if (hidden)
        set({
          left: window.innerWidth - 18,
          right: window.innerWidth - 18,
          top: 32,
          bottom: 32,
          width: 0,
          height: 0,
        })
      else if (ref.current?.offsetWidth) set(rectFromEvent(ref.current))
    }
    window.addEventListener("vialo-layout", open)
    return () => window.removeEventListener("vialo-layout", open)
  }, [hidden])
  const many = board.groups.length > 1
  return (
    <>
      {!hidden && (
        <span ref={ref} className="pane-layout-anchor">
          <TipButton
            className="panel-toggle pane-button"
            placement="bottom"
            tipEnabled={!anchor}
            tip={[t("paneLayout"), shortcut("Ctrl+Alt+L")].filter(Boolean).join(" · ")}
            aria-label={t("paneLayout")}
            aria-expanded={!!anchor}
            onClick={(e) => set(rectFromEvent(e.currentTarget))}
          >
            <Glyph kind={many ? board.layout : "columns"} />
          </TipButton>
        </span>
      )}
      {anchor && (
        <FloatingMenu anchor={anchor} minWidth={224} className="layout-popup" onClose={() => set(null)}>
          <div className="layout-options">
            {(Object.keys(layouts) as Layout[]).map((k) => (
              <button
                key={k}
                aria-pressed={board.layout === k}
                onClick={() => {
                  set(null)
                  layoutTo(k)
                }}
              >
                <Glyph kind={k} />
                {t(labels[k])}
              </button>
            ))}
          </div>
          {many && (
            <>
              <div className="menu-sep" />
              <button
                onClick={() => {
                  set(null)
                  usePanes.setState({ x: 50, y: 50 })
                }}
              >
                {t("paneEqual")}
              </button>
              <button
                disabled={preview}
                onClick={() => {
                  set(null)
                  usePanes.setState({ max: !board.max })
                }}
              >
                {t(board.max ? "paneBack" : "paneMax")}
              </button>
              <button
                onClick={() => {
                  set(null)
                  focusGroup((board.index + 1) % board.groups.length, true)
                }}
              >
                {t("paneNext")}
              </button>
            </>
          )}
        </FloatingMenu>
      )}
    </>
  )
}

export function PaneActions({ index }: { index: number }) {
  const b = usePanes(),
    locked = b.groups[index]?.locked
  const shortcut = useShortcut()
  return (
    <div className="pane-actions">
      <IconTipButton
        placement="bottom"
        aria-pressed={locked}
        className={locked ? "is-on" : undefined}
        tip={[t("readOnlyMode"), shortcut("Ctrl+Shift+R")].filter(Boolean).join(" · ")}
        aria-label={t("readOnlyMode")}
        onClick={() => {
          focusGroup(index)
          toggleReadOnlyMode()
        }}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <rect x="5" y="10" width="14" height="11" rx="2" />
          <path d={locked ? "M8 10V7a4 4 0 0 1 8 0v3" : "M8 10V7a4 4 0 0 1 8 0"} />
        </svg>
      </IconTipButton>
      <IconTipButton
        placement="bottom"
        tip={t("paneClose")}
        aria-label={t("paneClose")}
        onClick={() => {
          collapseGroup(index)
        }}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <path d="M12 4v16M15 9l3 6m0-6-3 6" />
        </svg>
      </IconTipButton>
    </div>
  )
}

export async function openInPane(id: string, index: number) {
  const tab = useWorkspace.getState().tabs.find((t) => t.id === id)
  if (tab) await activateTab(id, index)
}
export async function splitPath(path: string) {
  const b = usePanes.getState()
  if (b.groups.length >= 4) return
  await dockFile(path, { index: b.index, edge: b.groups.length === 1 ? "right" : "bottom" })
}
export function dropDestination(dock: Dock) {
  const b = usePanes.getState()
  const root = useWorkspace.getState().root
  const group = b.groups[dock.index]
  let added: typeof group | undefined
  return () => {
    if (dock.blocked) return
    const now = usePanes.getState()
    if (added) {
      const index = now.groups.indexOf(added)
      return index < 0 ? undefined : index
    }
    if (!root && !group.current && !dock.edge && !now.groups.includes(group)) return now.index
    if (
      (root && root !== useWorkspace.getState().root) ||
      now.groups[dock.index] !== group ||
      now.layout !== b.layout
    )
      return
    const to = dock.edge
      ? addPane(
          dock.edge === "top" || dock.edge === "bottom",
          dock.edge === "top" || dock.edge === "left",
          dock.index,
        )
      : dock.index
    if (to !== undefined) added = usePanes.getState().groups[to]
    animateTabs(dock.rail)
    return to
  }
}
export async function dockFile(path: string, dock: Dock) {
  const resolve = dropDestination(dock)
  let to: number | undefined
  await openPath(path, () => {
    to = resolve()
    return to
  })
  const current = usePanes.getState()
  if (to === undefined || current.index !== to) return
  const id = current.groups[to].current
  if (id && dock.rail && dock.before && id !== dock.before) moveView(to, to, id, dock.before)
  landed()
}
function addPane(vertical: boolean, first: boolean, over?: number) {
  const b = usePanes.getState(),
    n = b.groups.length
  if (n >= 4) return
  const stacked = n === 2 ? b.layout === "rows" : !!b.stacked
  const at = n === 3 ? (b.layout === "left" ? 0 : 1) : (over ?? b.index)
  const original = b.groups[b.index]
  layoutTo(n === 1 ? (vertical ? "rows" : "columns") : n === 2 ? (at === 0 ? "right" : "left") : "grid")
  const groups = usePanes.getState().groups.slice()
  const added = groups.pop()!
  const bottom = n === 3 ? at + 2 : n
  groups.splice(bottom, 0, added)
  if (first) [groups[at], groups[bottom]] = [groups[bottom], groups[at]]
  // With a stacked pair the third pane divides one row, not one column.
  if (n === 3 && stacked) [groups[1], groups[2]] = [groups[2], groups[1]]
  const source = groups.indexOf(original)
  const target = groups.indexOf(added)
  usePanes.setState({
    groups,
    index: source,
    stacked: n === 2 && stacked,
    x: n > 1 && !stacked ? b.x : 50,
    y: n > 1 && stacked ? b.y : 50,
  })
  return target
}
export function movePaneTab(from: number, to: number, id: string, before?: string) {
  const origin = usePanes.getState().groups[from]
  moveView(from, to, id, before)
  const after = usePanes.getState()
  const selected = after.groups[after.index]
  if (
    from !== to &&
    selected.slots.some((v) => v.id === id) &&
    useWorkspace.getState().tabs.find((t) => t.id === id)?.deferred
  )
    void activateTab(id, after.index)
  if (origin !== selected && origin?.slots.length && !origin.current) {
    const next = origin.slots[0].id
    void loadPaneTab(
      next,
      () => usePanes.getState().groups.includes(origin) && !origin.current && origin.slots[0]?.id === next,
    )
  }
}
export function splitTab(id: string, vertical = false, first = false, over?: number) {
  const initial = usePanes.getState().index
  const target = addPane(vertical, first, over)
  if (target === undefined) return
  const b = usePanes.getState(),
    source = b.index
  if (b.groups[source].slots.length > 1 || (over !== undefined && over !== initial))
    movePaneTab(source, target, id)
  else void openInPane(id, target)
}

export function Picker({ index }: { index: number }) {
  const tabs = useWorkspace((s) => s.tabs),
    root = useWorkspace((s) => s.root)
  const [query, set] = useState(""),
    [files, update] = useState<string[]>([])
  const [searching, setSearching] = useState(false)
  const [cursor, select] = useState(0)
  const term = query.trim().toLowerCase()
  useEffect(() => {
    if (!root || !term) {
      setSearching(false)
      update([])
      return
    }
    setSearching(true)
    let cancelled = false
    const timer = setTimeout(
      () =>
        void collectMarkdownFiles(root, true, false, () => cancelled)
          .then((list) => {
            if (!cancelled) update(list.map((f) => f.path))
          })
          .catch(() => {})
          .finally(() => {
            if (!cancelled) setSearching(false)
          }),
      140,
    )
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [root, !!term])
  const items = tabs.map((tab) => ({
    path: tab.path || "",
    label: noteTitle(tab.path, t("untitled")),
    run: () => openInPane(tab.id, index),
  }))
  const existing = new Set(items.map((i) => pathKey(i.path)))
  const recent = recentFiles(root)
  const extra = (term ? files : recent)
    .filter((path) => !existing.has(pathKey(path)) && path.toLowerCase().includes(term))
    .slice(0, 40)
  const options = [
    ...items.filter((i) => (i.label + i.path).toLowerCase().includes(term)),
    ...extra.map((path) => ({
      path,
      label: noteTitle(path, t("untitled")),
      run: () => dockFile(path, { index }),
    })),
  ]
  return (
    <div className="pane-picker">
      <div className="pane-picker-inner">
        <h3>{t("paneChoose")}</h3>
        <label className="pane-search">
          <svg
            aria-hidden="true"
            width="16"
            height="16"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
          >
            <circle cx="6.8" cy="6.8" r="4.6" />
            <path d="m10.2 10.2 3.6 3.6" />
          </svg>
          <input
            type="search"
            placeholder={t("quickOpen")}
            aria-label={t("quickOpen")}
            value={query}
            onChange={(e) => {
              set(e.target.value)
              select(0)
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return
              if (e.key === "Enter") void options[cursor]?.run()
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault()
                const i = Math.max(0, Math.min(options.length - 1, cursor + (e.key === "ArrowUp" ? -1 : 1)))
                select(i)
                e.currentTarget
                  .closest(".pane-picker")
                  ?.querySelectorAll(".pane-result")
                  [i]?.scrollIntoView({ block: "nearest" })
              }
            }}
          />
        </label>
        <div className="pane-new">
          <button onClick={() => newUntitled()}>
            <IconPlus width={16} height={16} />
            <span>{t("newFile")}</span>
          </button>
          <button onClick={() => void openFile()}>
            <svg
              aria-hidden="true"
              width="16"
              height="16"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.3"
              strokeLinejoin="round"
            >
              <path d="M1.5 12.5V3.7a1 1 0 0 1 1-1H6l1.7 1.8h4.6a1 1 0 0 1 1 1V7M1.5 12.5 3.3 7h11.4L13 12.5a1 1 0 0 1-1 .8H2.4a.9.9 0 0 1-.9-.8Z" />
            </svg>
            <span>{t("openFile")}</span>
          </button>
        </div>
        {term && !searching && !options.length && (
          <div role="status" className="pane-no-results">
            {t("noMatches")}
          </div>
        )}
        <div className="pane-results">
          {options.map((item, i) => {
            const relative = workspacePath(root, item.path)
            const folder = relative?.includes("/") ? relative.slice(0, relative.lastIndexOf("/")) : ""
            const section = !term && (i === 0 || i === items.length)
            return (
              <div key={i}>
                {section && (
                  <div className="pane-section">
                    {i < items.length ? t("paneOpened") : t("recent")}
                    <span>{i < items.length ? items.length : extra.length}</span>
                  </div>
                )}
                <button
                  className="pane-result"
                  data-chosen={cursor === i}
                  data-tip={item.path}
                  onClick={() => void item.run()}
                >
                  <FileIcon path={item.path} />
                  <span>{item.label}</span>
                  {folder && <small>{folder}</small>}
                  <IconChevronRight className="pane-result-arrow" width={13} height={13} />
                </button>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
function recentFiles(root: string | null): string[] {
  try {
    const paths = JSON.parse(localStorage.getItem("vialo.recentDocs:" + root) || "[]")
    return Array.isArray(paths) ? paths.filter((p) => typeof p === "string") : []
  } catch {
    return []
  }
}
export function recordRecent(root: string | null, path: string) {
  if (!root) return
  try {
    localStorage.setItem(
      "vialo.recentDocs:" + root,
      JSON.stringify([path, ...recentFiles(root).filter((p) => p !== path)].slice(0, 12)),
    )
  } catch {}
}

export function Board({ children }: { children: ReactNode }) {
  const b = usePanes(),
    preview = useWorkspace((s) => s.splitPreview)
  const root = useRef<HTMLDivElement>(null)
  const [small, compact] = useState(false)
  const horizontal = b.layout !== "rows",
    vertical = b.layout !== "columns"
  useEffect(() => {
    if (b.groups.length === 1 || typeof ResizeObserver === "undefined") {
      compact(false)
      return
    }
    const obs = new ResizeObserver(([entry]) =>
      compact((horizontal && entry.contentRect.width < 570) || (vertical && entry.contentRect.height < 340)),
    )
    obs.observe(root.current!)
    return () => obs.disconnect()
  }, [b.layout])
  const solo = b.max || preview || small
  useEffect(() => {
    usePanes.setState({ compact: small })
  }, [small])
  const split = (axis: "x" | "y") => {
    const update = (n: number) => usePanes.setState({ [axis]: Math.min(78, Math.max(22, n)) })
    return (
      <div
        className={"pane-divider " + axis}
        role="separator"
        tabIndex={0}
        aria-orientation={axis === "x" ? "vertical" : "horizontal"}
        aria-valuenow={Math.round(b[axis])}
        onDoubleClick={() => update(50)}
        onPointerDown={(e) => {
          e.preventDefault()
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
          const r = root.current!.getBoundingClientRect()
          update(100 * (axis === "x" ? (e.clientX - r.left) / r.width : (e.clientY - r.top) / r.height))
        }}
        onKeyDown={(e) => {
          const delta = axis === "x" ? ["ArrowLeft", "ArrowRight"] : ["ArrowUp", "ArrowDown"]
          if (delta.includes(e.key)) {
            e.preventDefault()
            update(b[axis] + (e.key === delta[0] ? -3 : 3))
          }
        }}
      />
    )
  }
  return (
    <div
      ref={root}
      data-small={small}
      className={"pane-board " + (solo ? "solo" : b.layout + (b.stacked ? " stacked" : ""))}
      style={
        {
          "--px": "clamp(260px," + b.x + "%,100% - 260px)",
          "--py": "clamp(158px," + b.y + "%,100% - 158px)",
        } as React.CSSProperties
      }
    >
      {children}
      {!solo && b.groups.length > 1 && horizontal && split("x")}
      {!solo && b.groups.length > 1 && vertical && split("y")}
    </div>
  )
}
