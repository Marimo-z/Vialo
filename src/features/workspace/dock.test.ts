/** @vitest-environment jsdom */
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { startImageDrag } from "../editor/imageDrag"
import { useWorkspace } from "./store"
import { dropDestination } from "./PaneControls"
import { openDroppedItems } from "./workspace"
import { api } from "../../shared/api"
import { documents } from "../../shared/docs"
import { dockAt } from "./dock"
import { layoutTo, usePanes, watchBoard } from "./panes"

let stop: () => void
const move = vi.fn(),
  open = vi.fn()
let hit: Element
function pointer(type: string, x: number) {
  window.dispatchEvent(new MouseEvent(type, { clientX: x, clientY: 240 }))
}
function start(directory = false) {
  const tree = document.querySelector<HTMLDivElement>(".tree-wrap")!
  const button = tree.querySelector<HTMLButtonElement>(".tree-main")!
  button.dataset.directory = String(directory)
  button.setPointerCapture = vi.fn()
  startImageDrag(
    {
      button: 0,
      isPrimary: true,
      clientX: 0,
      clientY: 0,
      currentTarget: tree,
      target: button,
    } as unknown as Parameters<typeof startImageDrag>[0],
    move,
    open,
  )
}
beforeEach(() => {
  useWorkspace.setState({
    root: "C:/notes",
    tabs: [{ id: "a", path: "a.md", lineEnding: "lf", sourceMode: false }],
    activeId: "a",
  })
  stop = watchBoard()
  document.body.innerHTML =
    '<div class="tree-wrap"><button class="tree-main" data-path="C:/notes/file.md"></button><div class="tree-row"><button class="tree-main" data-path="C:/notes/sub" data-directory="true"></button></div></div><div class="pane-board"><section class="pane-cell" data-pane="0"></section></div>'
  hit = document.querySelector(".pane-cell")!
  hit.getBoundingClientRect = () => new DOMRect(0, 0, 900, 600)
  Object.defineProperties(hit.parentElement!, { clientWidth: { value: 900 }, clientHeight: { value: 600 } })
  document.elementFromPoint = () => hit
})
afterEach(() => {
  window.dispatchEvent(new Event("blur"))
  stop()
  document.body.replaceChildren()
  useWorkspace.setState(useWorkspace.getInitialState())
  usePanes.setState(usePanes.getInitialState())
  vi.restoreAllMocks()
  vi.clearAllMocks()
})
it("reuses the preview across edge changes and opens exactly once on release", () => {
  start()
  pointer("pointermove", 20)
  const overlay = document.querySelector(".pane-drop-preview")
  expect(overlay).toBeTruthy()
  pointer("pointermove", 880)
  expect(document.querySelector(".pane-drop-preview")).toBe(overlay)
  pointer("pointerup", 880)
  expect(open).toHaveBeenCalledExactlyOnceWith("C:/notes/file.md", { index: 0, edge: "right" })
  expect(move).not.toHaveBeenCalled()
  expect(document.querySelector(".pane-drop-preview")).toBeNull()
})
it("switches back to folder move after passing over a pane", () => {
  start()
  pointer("pointermove", 400)
  hit = document.querySelector(".tree-row")!
  pointer("pointermove", 30)
  expect(document.querySelector(".pane-drop-preview")).toBeNull()
  expect(hit.classList.contains("is-drop-target")).toBe(true)
  pointer("pointerup", 30)
  expect(move).toHaveBeenCalledExactlyOnceWith("C:/notes/file.md", "C:/notes/sub")
  expect(open).not.toHaveBeenCalled()
})
it("does not open folders or act on cancelled drags", () => {
  start(true)
  pointer("pointermove", 400)
  pointer("pointerup", 400)
  start()
  pointer("pointermove", 400)
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))
  pointer("pointerup", 400)
  expect(open).not.toHaveBeenCalled()
  expect(move).not.toHaveBeenCalled()
  expect(document.querySelector(".pane-drop-preview,.image-drag-label")).toBeNull()
})
it("keeps a full grid unchanged and suggests the tab bar", () => {
  layoutTo("grid")
  start()
  pointer("pointermove", 899)
  pointer("pointerup", 899)
  expect(open).not.toHaveBeenCalled()
  expect(dockAt(450, 300)).toEqual({ index: 0, blocked: true })
})

it.each([
  [450, 300, "right"],
  [350, 310, "left"],
  [480, 100, "top"],
  [465, 475, "bottom"],
] as const)("splits the entire occupied body at %i,%i", (x, y, edge) => {
  expect(dockAt(x, y)).toEqual({ index: 0, edge })
})
it("opens in a picker without splitting and uses the perpendicular axis for the next split", () => {
  layoutTo("rows")
  expect(dockAt(530, 300)).toEqual({ index: 0, edge: "right" })
  hit.setAttribute("data-pane", "1")
  expect(dockAt(530, 300)).toEqual({ index: 1 })
  hit.setAttribute("data-pane", "0")
  layoutTo("columns")
  expect(dockAt(420, 325)).toEqual({ index: 0, edge: "bottom" })
})

it("opens several OS documents in a single new group without replacing the source", async () => {
  vi.spyOn(api, "setTitle").mockResolvedValue()
  vi.spyOn(api, "takeDrop").mockResolvedValue({
    folder: null,
    notes: ["C:/notes/b.md", "C:/notes/c.md"],
    skipped: 0,
  })
  vi.spyOn(api, "openExternalNote").mockImplementation(async (path) => ({
    path,
    root: "C:/notes",
    text: path,
    lineEnding: "lf",
    rootChanged: false,
  }))
  await openDroppedItems(dropDestination(dockAt(460, 300)!))
  const { groups } = usePanes.getState()
  try {
    expect(groups.map((g) => g.slots.length)).toEqual([1, 2])
    expect(groups[0].current).toBe("a")
    expect(documents.get(groups[1].current!)?.text).toBe("C:/notes/c.md")
  } finally {
    for (const tab of useWorkspace.getState().tabs) if (tab.id !== "a") documents.remove(tab.id)
  }
})
