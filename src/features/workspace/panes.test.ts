/** @vitest-environment jsdom */
import { afterEach, beforeEach, expect, it } from "vitest"
import { validateBindings } from "../../app/keybindings"
import { useWorkspace, type TabInfo } from "./store"
import { useGeneral } from "../settings/general"
import {
  collapseGroup,
  closeMirror,
  currentGroup,
  focusGroup,
  layoutTo,
  layouts,
  moveView,
  restoreBoard,
  saveBoard,
  savedBoard,
  showInGroup,
  usePanes,
  watchBoard,
  type Layout,
} from "./panes"

const tabs = ["a", "b", "c"].map((id): TabInfo => ({ id, path: id + ".md", sourceMode: false, lineEnding: "lf" }))
let stop: () => void
beforeEach(() => {
  useWorkspace.setState({ ready: true, root: "notes", tabs, activeId: "a", readOnlyMode: false })
  stop = watchBoard()
})
afterEach(() => {
  stop()
  localStorage.clear()
  useGeneral.setState(useGeneral.getInitialState())
  useWorkspace.setState(useWorkspace.getInitialState())
})

it("preserves every document across all template changes", () => {
  for (const layout of Object.keys(layouts) as Layout[]) {
    layoutTo(layout)
    const { groups } = usePanes.getState()
    expect(groups).toHaveLength(layouts[layout])
    expect(groups.flatMap((g) => g.slots.map((v) => v.id))).toEqual(["a", "b", "c"])
    if (groups.length > 1) expect(groups.at(-1)?.current).toBeNull()
  }
})

it("keeps the current mirror and its position on merge", () => {
  layoutTo("columns")
  showInGroup(1, "a")
  const view = currentGroup().slots[0]
  view.position = { cursor: 42, scrollTop: 120 }
  useWorkspace.getState().setReadOnlyMode(true)
  focusGroup(0)
  expect(useWorkspace.getState().readOnlyMode).toBe(false)
  focusGroup(1)
  expect(useWorkspace.getState().readOnlyMode).toBe(true)
  layoutTo("single")
  expect(currentGroup().slots.find((v) => v.id === "a")).toBe(view)
  expect(useWorkspace.getState().tabs).toHaveLength(3)
  expect(closeMirror("a")).toBe(false)
})

it("closes a mirror without dropping the original and moves tags between groups", () => {
  layoutTo("columns")
  showInGroup(1, "a")
  expect(closeMirror("a")).toBe(true)
  expect(usePanes.getState().groups[0].current).toBe("a")
  expect(useWorkspace.getState().tabs).toHaveLength(3)
  expect(usePanes.getState().layout).toBe("single")
  layoutTo("columns")
  moveView(0, 1, "b")
  expect(currentGroup().current).toBe("b")
  expect(usePanes.getState().groups[0].slots.map((v) => v.id)).toEqual(["a", "c"])
  collapseGroup(1)
  expect(usePanes.getState().layout).toBe("single")
  expect(currentGroup().slots).toHaveLength(3)
})

it("restores positions per view and respects both preferences", () => {
  layoutTo("rows")
  currentGroup().slots[0].position = { cursor: 2, scrollTop: 4 }
  showInGroup(1, "a")
  currentGroup().slots[0].position = { cursor: 12, scrollTop: 42 }
  usePanes.setState({ max: true, y: 61 })
  saveBoard()
  expect(savedBoard("other")).toBeNull()
  layoutTo("single")
  restoreBoard(savedBoard("notes")!)
  const b = usePanes.getState()
  expect([b.index, b.y, b.max]).toEqual([1, 61, false])
  expect(b.groups.map((g) => g.slots[0].position?.cursor)).toEqual([2, 12])
  useGeneral.setState({ rememberCursor: false })
  expect(savedBoard("notes")?.groups[0].slots[0].position).toBeUndefined()
  useGeneral.setState({ restorePanes: false })
  expect(savedBoard("notes")).toBeNull()
})

it("rejects corrupt layout data without touching open documents", () => {
  localStorage.setItem("vialo.panes.v1:notes", '{"layout":"grid","groups":[1]}')
  expect(savedBoard("notes")).toBeNull()
  expect(useWorkspace.getState().tabs).toEqual(tabs)
})
it("keeps an existing assignment that occupies a new default", () => {
  expect(validateBindings({ save: "F6" })).toEqual({ save: "F6", paneNext: "" })
})

it.each([0, 1, 2, 3])("closes emptied grid cell %i while preserving the three other views", (index) => {
  layoutTo("grid")
  for (let i = 1; i < 4; i++) showInGroup(i, "a")
  focusGroup(index)
  if (!index) {
    moveView(0, 1, "b")
    moveView(0, 2, "c")
    focusGroup(0)
  }
  const original = usePanes.getState().groups
  expect(closeMirror("a")).toBe(true)
  const b = usePanes.getState()
  expect(b.layout).toBe(index % 2 ? "right" : "left")
  expect(b.groups).toHaveLength(3)
  expect(currentGroup()).toBe(original[index ^ 2])
  expect(b.groups).not.toContain(original[index])
  expect(b.groups.map((g) => g.current)).toEqual(index === 0 ? ["c", "b", "a"] : ["a", "a", "a"])
})
it("keeps a new picker open and collapses only panes that lost their last document", () => {
  layoutTo("left")
  moveView(0, 2, "c")
  const picker = usePanes.getState().groups[1]
  useWorkspace.getState().setTabs(tabs.slice(0, 2))
  expect(usePanes.getState().groups).toHaveLength(2)
  expect(usePanes.getState().groups[1]).toBe(picker)
  expect(useWorkspace.getState().activeId).toBe("a")
})
it("keeps the drop target active when its index shifts, including on duplicate drops", () => {
  layoutTo("columns")
  moveView(0, 1, "b")
  moveView(0, 1, "c")
  showInGroup(1, "a")
  useWorkspace.getState().setReadOnlyMode(true)
  moveView(0, 1, "a", "c")
  expect(usePanes.getState().index).toBe(0)
  expect(usePanes.getState().layout).toBe("single")
  expect(useWorkspace.getState().tabs.map((t) => t.id)).toEqual(["b", "a", "c"])
  expect(useWorkspace.getState().readOnlyMode).toBe(true)
})
it("preserves stacked siblings when dragging out the entire full-height pane", () => {
  layoutTo("left")
  moveView(0, 1, "b")
  moveView(0, 2, "c")
  moveView(0, 2, "a")
  expect(usePanes.getState().layout).toBe("rows")
  expect(usePanes.getState().index).toBe(1)
  expect(currentGroup().current).toBe("a")
})
