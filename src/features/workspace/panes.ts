import { create } from "zustand"
import { editorBridge, type EditorHandle, type EditorViewState } from "../editor/bridge"
import { useWorkspace, type TabInfo } from "./store"
import { useGeneral } from "../settings/general"

export const layouts = { single: 1, columns: 2, rows: 2, left: 3, right: 3, grid: 4 }
export type Layout = keyof typeof layouts
let serial = 0
type Slot = { token: number; id: string; source: boolean; position?: EditorViewState; used: number }
type Group = { slots: Slot[]; current: string | null; locked: boolean }
export type Board = {
  stacked?: boolean
  compact?: boolean
  groups: Group[]
  index: number
  layout: Layout
  x: number
  y: number
  max: boolean
}
const group = (): Group => ({ slots: [], current: null, locked: false })
const initial = (): Board => ({
  compact: false,
  groups: [group()],
  index: 0,
  layout: "single",
  x: 50,
  y: 50,
  max: false,
})
export const usePanes = create<Board>(initial)
export const handles = new Map<number, EditorHandle>()
export function currentGroup() {
  const s = usePanes.getState()
  return s.groups[s.index]
}
const slot = (tab: TabInfo): Slot => ({ token: ++serial, id: tab.id, source: tab.sourceMode, used: 0 })
const key = (root: string) => "vialo.panes.v1:" + root
export function savedBoard(root: string): Board | null {
  if (!useGeneral.getState().restorePanes) return null
  try {
    const data = JSON.parse(localStorage.getItem(key(root)) || "null")
    if (
      !data ||
      typeof data.layout !== "string" ||
      !Object.hasOwn(layouts, data.layout) ||
      !Array.isArray(data.groups) ||
      layouts[data.layout as Layout] !== data.groups.length ||
      !Number.isInteger(data.index) ||
      !data.groups[data.index] ||
      ![data.x, data.y].every((v) => Number.isFinite(v) && v >= 15 && v <= 85)
    )
      return null
    for (const g of data.groups) {
      if (typeof g.locked !== "boolean" || !Array.isArray(g.slots)) return null
      for (const s of g.slots) {
        s.token = ++serial
        if (typeof s.id !== "string" || typeof s.source !== "boolean" || !Number.isFinite(s.used)) return null
        if (
          !useGeneral.getState().rememberCursor ||
          !Number.isSafeInteger(s.position?.cursor) ||
          !Number.isFinite(s.position?.scrollTop)
        )
          delete s.position
      }
    }
    return {
      groups: data.groups,
      layout: data.layout,
      stacked: data.groups.length === 3 && data.stacked === true,
      x: data.x,
      y: data.y,
      index: data.index,
      max: false,
      compact: false,
    }
  } catch {
    return null
  }
}
function snapshot(board: Board) {
  for (const [i, h] of handles) {
    const g = board.groups[i],
      s = g?.slots.find((v) => v.id === g.current)
    if (s && h.getDocument()?.id === s.id) s.position = h.getViewState()
  }
}
export function saveBoard() {
  const { root, ready, tabs } = useWorkspace.getState()
  if (!ready || !root || !useGeneral.getState().restorePanes) return
  if (!tabs.length) {
    try {
      localStorage.removeItem(key(root))
    } catch {}
    return
  }
  const b = usePanes.getState()
  snapshot(b)
  try {
    localStorage.setItem(key(root), JSON.stringify({ ...b, max: false }))
  } catch {
    /* storage unavailable */
  }
}
export function reconcile(board: Board, tabs: TabInfo[], active: string | null) {
  const byId = new Map(tabs.map((t) => [t.id, t]))
  const seen = new Set<string>()
  for (const g of board.groups) {
    const local = new Set<string>()
    g.slots = g.slots.filter((s) => {
      if (!byId.has(s.id) || local.has(s.id)) return false
      local.add(s.id)
      seen.add(s.id)
      return true
    })
    if (!g.current || !local.has(g.current)) g.current = g.slots.find((s) => !byId.get(s.id)?.deferred)?.id ?? null
  }
  const target = board.groups[board.index]
  for (const tab of tabs) if (!seen.has(tab.id)) target.slots.push(slot(tab))
  if (active && byId.has(active)) {
    if (!target.slots.some((s) => s.id === active))
      board.index = board.groups.findIndex((g) => g.slots.some((s) => s.id === active))
    board.groups[board.index].current = active
  }
  return board
}
let switching = false
function publish(b: Board) {
  const g = b.groups[b.index],
    w = useWorkspace.getState()
  const s = g.slots.find((v) => v.id === g.current)
  if (s) s.used = Date.now()
  switching = true
  try {
    usePanes.setState({ ...b, groups: [...b.groups] })
    const h = handles.get(b.index)
    if (h?.getDocument()?.id === g.current) editorBridge.current = h
    else editorBridge.current = null
    let tabs =
      s && w.tabs.some((t) => t.id === s.id && t.sourceMode !== s.source)
        ? w.tabs.map((t) => (t.id === s.id ? { ...t, sourceMode: s.source } : t))
        : w.tabs
    if (b.groups.length === 1 && tabs.length === g.slots.length && tabs.some((t, i) => t.id !== g.slots[i].id)) {
      const byId = new Map(tabs.map((t) => [t.id, t]))
      tabs = g.slots.map((v) => byId.get(v.id)!)
    }
    useWorkspace.setState({
      activeId: g.current,
      tabs,
      readOnlyMode: g.locked,
      status: g.current === w.activeId ? w.status : "",
    })
  } finally {
    switching = false
  }
}
export function restoreBoard(b: Board) {
  const w = useWorkspace.getState()
  reconcile(b, w.tabs, null)
  for (const g of b.groups) if (w.tabs.find((t) => t.id === g.current)?.deferred) g.current = null
  if (!b.groups.some((g) => g.current)) reconcile(b, w.tabs, w.activeId)
  publish(b)
}
export function focusGroup(index: number, focus = false) {
  const b = usePanes.getState()
  if (!b.groups[index]) return
  if (index !== b.index) {
    editorBridge.current?.commitCell?.()
    snapshot(b)
    publish({ ...b, index })
  }
  if (focus)
    requestAnimationFrame(() => {
      if (usePanes.getState().index !== index) return
      const view = handles.get(index)?.view
      if (view) view.focus()
      else document.querySelector<HTMLInputElement>('[data-pane="' + index + '"] .pane-picker input')?.focus()
    })
}
export function showInGroup(index: number, id: string) {
  const b = usePanes.getState(),
    t = useWorkspace.getState().tabs.find((t) => t.id === id)
  const g = b.groups[index]
  if (!t || !g || t.deferred) return
  editorBridge.current?.commitCell?.()
  snapshot(b)
  if (!g.slots.some((s) => s.id === id)) g.slots.push(slot(t))
  g.current = id
  publish({ ...b, index })
}
export function resizeBoard(b: Board, layout: Layout) {
  const n = layouts[layout]
  const groups = b.groups.slice(0, n)
  while (groups.length < n) groups.push(group())
  const index = Math.min(b.index, n - 1)
  for (const extra of b.groups.slice(n)) {
    const dst = groups[index]
    for (const s of extra.slots) {
      const i = dst.slots.findIndex((v) => v.id === s.id)
      if (i < 0) dst.slots.push(s)
      else if (s.used > dst.slots[i].used || (extra === b.groups[b.index] && extra.current === s.id))
        dst.slots[i] = s
    }
    if (extra === b.groups[b.index]) {
      dst.current = extra.current
      dst.locked = extra.locked
    }
  }
  if (n === 1 && !groups[0].current) groups[0].current = groups[0].slots[0]?.id ?? null
  return { ...b, stacked: false, layout, groups, index, max: false, x: 50, y: 50 }
}
export function layoutTo(layout: Layout) {
  editorBridge.current?.commitCell?.()
  const b = usePanes.getState()
  snapshot(b)
  const next = resizeBoard(b, layout)
  if (layout === "single") {
    const tabs = useWorkspace.getState().tabs
    const byId = new Map(tabs.map((t) => [t.id, t]))
    const ordered = next.groups[0].slots.flatMap((s) => byId.get(s.id) ?? [])
    if (ordered.length === tabs.length) {
      switching = true
      try {
        useWorkspace.getState().setTabs(ordered)
      } finally {
        switching = false
      }
    }
  }
  const w = useWorkspace.getState()
  if (w.splitPreview) w.setSplitPreview(false)
  if (layout === "single" && w.tabs.find((t) => t.id === next.groups[0].current)?.deferred)
    next.groups[0].current = null
  publish(next)
}
// Keep the remaining cells in their original column when a quadrant goes away.
function withoutGroup(b: Board, index: number): Board {
  const old = b.groups
  if (!old[index] || old.length === 1) return b
  let order = old.map((_, i) => i).filter((i) => i !== index)
  let layout: Layout = "single"
  let neighbor = order[0]
  if (b.layout === "grid") {
    order = [
      [2, 1, 3],
      [0, 3, 2],
      [0, 1, 3],
      [0, 1, 2],
    ][index]
    layout = index % 2 === 0 ? "left" : "right"
    neighbor = index ^ 2
  } else if (old.length === 3) {
    const main = b.layout === "left" ? 0 : 1
    layout = (index === main) !== !!b.stacked ? "rows" : "columns"
    neighbor = index === main ? order[0] : index === 2 ? 1 - main : 2
  }
  const groups = order.map((i) => old[i])
  const selected = b.index === index ? neighbor : b.index
  const next = groups[order.indexOf(selected)]
  const active = next.current || b.index !== index ? next : (groups.find((g) => g.current) ?? next)
  return { ...b, stacked: false, groups, index: groups.indexOf(active), layout, max: false, compact: false }
}
export function collapseGroup(index: number) {
  const b = usePanes.getState()
  if (b.groups.length < 2 || !b.groups[index]) return
  editorBridge.current?.commitCell?.()
  snapshot(b)
  const next = withoutGroup(b, index)
  const target = next.groups[next.index]
  const removed = b.groups[index]
  for (const s of removed.slots) if (!target.slots.some((v) => v.id === s.id)) target.slots.push(s)
  if (!target.current) target.current = removed.current
  publish(next)
}

export function moveView(from: number, to: number, id: string, before?: string) {
  const b = usePanes.getState(),
    a = b.groups[from],
    z = b.groups[to]
  const v = a?.slots.find((s) => s.id === id)
  if (!v || !z || before === id) return
  editorBridge.current?.commitCell?.()
  snapshot(b)
  a.slots = a.slots.filter((s) => s !== v)
  if (a.current === id)
    a.current = a.slots.find((s) => !useWorkspace.getState().tabs.find((t) => t.id === s.id)?.deferred)?.id ?? null
  z.slots = z.slots.filter((s) => s.id !== id)
  const at = z.slots.findIndex((s) => s.id === before)
  z.slots.splice(at < 0 ? z.slots.length : at, 0, v)
  if (!useWorkspace.getState().tabs.find((t) => t.id === id)?.deferred) z.current = id
  const next = { ...b, index: to }
  publish(a.slots.length ? next : withoutGroup(next, from))
}
export function closeMirror(id: string) {
  const b = usePanes.getState(),
    g = currentGroup()
  if (!g.slots.some((s) => s.id === id) || !b.groups.some((x) => x !== g && x.slots.some((s) => s.id === id)))
    return false
  editorBridge.current?.commitCell?.()
  snapshot(b)
  g.slots = g.slots.filter((s) => s.id !== id)
  if (g.current === id)
    g.current = g.slots.find((s) => !useWorkspace.getState().tabs.find((t) => t.id === s.id)?.deferred)?.id ?? null
  publish(g.slots.length ? b : withoutGroup(b, b.index))
  return true
}
export function watchBoard() {
  const w = useWorkspace.getState()
  usePanes.setState(reconcile(initial(), w.tabs, w.activeId))
  let timer = 0
  const schedule = () => {
    clearTimeout(timer)
    if (useWorkspace.getState().ready) timer = window.setTimeout(saveBoard, 400)
  }
  const unsub = useWorkspace.subscribe((s, prev) => {
    if (switching) return
    if ((s.root !== prev.root && (prev.root || !prev.tabs.length)) || (prev.tabs.length && !s.tabs.length)) {
      usePanes.setState(initial())
      clearTimeout(timer)
    }
    if (
      s.tabs === prev.tabs &&
      s.activeId === prev.activeId &&
      s.root === prev.root &&
      s.readOnlyMode === prev.readOnlyMode
    )
      return
    const b = usePanes.getState()
    snapshot(b)
    const old = b.index
    // Empty pickers created explicitly stay open until their first tab leaves.
    const occupied = b.groups.filter((g) => g.slots.length)
    reconcile(b, s.tabs, s.activeId)
    if (b.groups.length > 1 && occupied.some((g) => !g.slots.length)) {
      let next = b
      for (const g of occupied) if (!g.slots.length) next = withoutGroup(next, next.groups.indexOf(g))
      publish(next)
      return
    }
    const g = b.groups[b.index]
    if (s.readOnlyMode !== prev.readOnlyMode || b.groups.length === 1) g.locked = s.readOnlyMode
    const v = g.slots.find((v) => v.id === s.activeId),
      tab = s.tabs.find((t) => t.id === s.activeId)
    if (v && s.activeId !== prev.activeId) v.used = Date.now()
    if (v && tab && prev.tabs.find((t) => t.id === s.activeId)?.sourceMode !== tab.sourceMode)
      v.source = tab.sourceMode
    if (!s.activeId && prev.activeId) g.current = null
    if (b.groups.length === 1 && s.tabs !== prev.tabs) {
      const slots = new Map(g.slots.map((v) => [v.id, v]))
      g.slots = s.tabs.map((t) => slots.get(t.id) ?? slot(t))
    }
    if (old !== b.index || (v && tab && v.source !== tab.sourceMode)) publish(b)
    else usePanes.setState({ groups: [...b.groups] })
  })
  const stop = usePanes.subscribe(schedule)
  window.addEventListener("pagehide", saveBoard)
  return () => {
    unsub()
    stop()
    clearTimeout(timer)
    window.removeEventListener("pagehide", saveBoard)
  }
}
