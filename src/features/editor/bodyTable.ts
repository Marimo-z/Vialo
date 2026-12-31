import type { EditorView } from "@codemirror/view"
import { t, type Key } from "../../shared/i18n"
import { clamp, label, type Item, type Overlay } from "./bodyOverlay"
import { canTableAction, extendTable, findTableAt, reorderTable, tableAction, type MdTable } from "./tableOps"

type Action = Parameters<typeof tableAction>[1]
const rowActions: [Action, Key][] = [
  ["rowAbove", "tableRowAbove"],
  ["rowBelow", "tableRowBelow"],
  ["rowUp", "tableRowUp"],
  ["rowDown", "tableRowDown"],
  ["delRow", "tableDelRow"],
]
const colActions: [Action, Key][] = [
  ["colLeft", "tableColLeft"],
  ["colRight", "tableColRight"],
  ["colLeftMove", "tableColMoveLeft"],
  ["colRightMove", "tableColMoveRight"],
  ["alignLeft", "tableAlignLeft"],
  ["alignCenter", "tableAlignCenter"],
  ["alignRight", "tableAlignRight"],
  ["delCol", "tableDelCol"],
]

export function tableControls(
  ui: Overlay,
  view: EditorView,
  wrap: HTMLElement,
  cell: HTMLElement,
  locate: () => number,
) {
  let row = Number(cell.dataset.row),
    col = Number(cell.dataset.col)
  const current = () => {
    const table = findTableAt(view.state, locate())
    return table && { ...table, row, col }
  }
  const table = current()
  if (!table) return
  const act = (run: (target: MdTable) => void) => {
    const now = current()
    if (now) run(now)
  }
  function items(actions: [Action, Key][], target = current()): Item[] {
    if (!target) return []
    return actions
      .filter(([key]) => canTableAction(target, key))
      .map(([key, text]) => [t(text), () => act((target) => tableAction(view, key, target))])
  }
  const all = items(
    [
      ["copy", "tableCopy"],
      ["format", "tableFormat"],
      ["delete", "tableDelete"],
    ],
    table,
  )
  if (view.state.readOnly) return { items: all.slice(0, 1), hover: undefined }
  const bounds = wrap.getBoundingClientRect(),
    r = wrap.querySelector("table")!.getBoundingClientRect()
  const viewport = view.scrollDOM.getBoundingClientRect()
  const left = Math.max(viewport.left, bounds.left, r.left),
    right = Math.min(viewport.right, bounds.right, r.right)
  let c = cell.getBoundingClientRect()
  const positions: (() => void)[] = []
  // A tall table can extend well past the editor. Clip the target before
  // painting it, so the preview cannot be pushed up over the title bar.
  function highlight(columns: boolean, box: DOMRect) {
    const x = columns ? Math.max(left, box.left) : left
    const y = Math.max(viewport.top, columns ? r.top : box.top)
    const endX = columns ? Math.min(right, box.right) : right
    const endY = Math.min(viewport.bottom, columns ? r.bottom : box.bottom)
    if (endX > x && endY > y) ui.showMark(x, y, endX - x, endY - y)
  }
  for (const columns of [false, true]) {
    const append = (n: number) => act((target) => extendTable(view, target, columns, n))
    if (columns || r.bottom + 3 + 12 <= viewport.bottom - 2) {
      const y = Math.max(viewport.top, r.top),
        h = Math.min(viewport.bottom, r.bottom) - y
      const x = columns ? right + 4 : left,
        top = columns ? y : r.bottom + 3
      ui.button(
        "+",
        label(columns ? "col" : "row"),
        x,
        top,
        () => append(1),
        (dx, dy, e) => {
          const count = clamp(Math.ceil((columns ? dx : dy) / (columns ? 60 : 32)), 100)
          ui.showMark(e.clientX + 9, e.clientY - 30, 54, 24, "+" + count)
          return count ? () => append(count) : undefined
        },
        columns ? "bt-add bt-right" : "bt-add",
        columns ? { width: 16, height: h } : { width: right - left, height: 12 },
      )
    }
    if (columns && (r.top < viewport.top || r.top + 11 > viewport.bottom - 2)) continue
    const handle = ui.button(
      columns ? "⋯" : "⋮",
      label(columns ? "cols" : "rows"),
      left - 12,
      r.top - 11,
      () => {
        highlight(columns, c)
        ui.popup(handle, items(columns ? colActions : rowActions))
      },
      (_dx, _dy, e) => {
        if (!columns && !row) return
        const cells = Array.from(
          wrap.querySelectorAll<HTMLElement>(columns ? '[data-row="0"][data-col]' : 'tbody [data-col="0"]'),
        )
        const i = cells.findIndex((el) => {
          const b = el.getBoundingClientRect()
          return columns ? e.clientX < b.right : e.clientY < b.bottom
        })
        const index = i < 0 ? cells.length - 1 : i
        if (!cells[index]) return
        const b = cells[index].getBoundingClientRect()
        highlight(columns, b)
        return () => act((target) => reorderTable(view, target, columns, index))
      },
    )
    handle.classList.add("bt-edge")
    if (!columns && left - viewport.left < 42) {
      handle.style.width = "14px"
      handle.style.left = left - 7 + "px"
    }
    const position = () => {
      if (columns) handle.style.left = (Math.max(c.left, left) + Math.min(c.right, right)) / 2 - 11 + "px"
      else {
        const top = (c.top + c.bottom) / 2 - 11
        handle.style.top = top + "px"
        handle.style.display = viewport.height && (top < viewport.top || top + 22 > viewport.bottom - 2) ? "none" : ""
      }
    }
    position()
    positions.push(position)
  }
  // Keep the add bars mounted while crossing cell boundaries.
  return {
    items: all,
    hover(next: HTMLElement) {
      if (cell === next) return
      cell = next
      row = Number(cell.dataset.row)
      col = Number(cell.dataset.col)
      c = cell.getBoundingClientRect()
      positions.forEach((position) => position())
    },
  }
}
