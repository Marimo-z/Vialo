import { t } from "../../shared/i18n"
import { usePanes } from "./panes"

type Edge = "left" | "right" | "top" | "bottom"
export type Dock = { index: number; blocked?: boolean; edge?: Edge; rail?: HTMLElement; before?: string }

// Hit-test the actual pane under pointer capture. No tree or toolbar is a pane.
export function dockAt(x: number, y: number, id?: string): Dock | undefined {
  const hit = document.elementFromPoint(x, y)
  const cell = hit?.closest<HTMLElement>(".pane-cell")
  const rail = hit?.closest<HTMLElement>(".tabstrip")
  if (!cell && !rail) return
  const b = usePanes.getState()
  const index = Number(cell?.dataset.pane ?? 0)
  if (rail) {
    const tabs = Array.from(rail.querySelectorAll<HTMLElement>("[data-tab-id]")).filter(
      (el) => el.dataset.tabId !== id,
    )
    const before = tabs.find((el) => x < el.getBoundingClientRect().left + el.offsetWidth / 2)?.dataset.tabId
    return { index, rail, before }
  }
  if (!b.groups[index]?.current) return { index }
  const board = cell!.parentElement!
  const wide = board.clientWidth >= 570,
    tall = board.clientHeight >= 340
  if (b.groups.length === 4 || (b.groups.length > 1 ? !wide || !tall : !wide && !tall))
    return { index, blocked: true }

  // Two panes split perpendicular to their divider. With three panes, the
  // spanning pane is the only one that still has room in the 2-by-2 grid.
  const target = b.groups.length === 3 ? (b.layout === "left" ? 0 : 1) : index
  const r = cell!.getBoundingClientRect()
  const top = cell!.querySelector(":scope > .tabstrip")?.getBoundingClientRect().bottom ?? r.top
  const u = (x - r.left) / r.width,
    v = (y - top) / Math.max(1, r.bottom - top)
  const across =
    b.layout === "single"
      ? wide && (!tall || (v >= 0.25 && v <= 0.75) || Math.abs(u - 0.5) >= Math.abs(v - 0.5))
      : b.layout === "rows" || !!b.stacked
  const edge = across ? (u < 0.5 ? "left" : "right") : v < 0.5 ? "top" : "bottom"
  return { index: target, edge }
}

// A single overlay survives pointer moves, so its transition never restarts in-place.
let overlay: HTMLDivElement | undefined
export function previewDock(dock?: Dock): void {
  if (!dock) {
    overlay?.remove()
    overlay = undefined
    return
  }
  const node = dock.rail ?? document.querySelector<HTMLElement>('.pane-cell[data-pane="' + dock.index + '"]')
  if (!node) return previewDock()
  const rect = node.getBoundingClientRect()
  let { left, top, width, height } = rect
  const { edge, rail } = dock
  if (rail) {
    const tabs = Array.from(rail.querySelectorAll<HTMLElement>("[data-tab-id]"))
    const bounds = rail.querySelector(".tabs")!.getBoundingClientRect()
    const x =
      tabs.find((t) => t.dataset.tabId === dock.before)?.getBoundingClientRect().left ??
      tabs.at(-1)?.getBoundingClientRect().right ??
      bounds.left
    left = Math.min(bounds.right - 3, Math.max(bounds.left, x - 1))
    width = 3
  } else {
    if (edge === "left" || edge === "right") width /= 2
    if (edge === "top" || edge === "bottom") height /= 2
    if (edge === "right") left += width
    if (edge === "bottom") top += height
    left += 5
    width -= 10
  }
  if (!overlay) {
    overlay = document.createElement("div")
    overlay.className = "pane-drop-preview"
    overlay.setAttribute("aria-hidden", "true")
    document.body.append(overlay)
  }
  overlay.classList.toggle("is-rail", !!rail)
  overlay.classList.toggle("is-blocked", !!dock.blocked)
  const message = dock.blocked ? t("paneDropTabs") : ""
  if (overlay.textContent !== message) overlay.textContent = message
  Object.assign(overlay.style, {
    transform: "translate3d(" + left + "px," + (top + 5) + "px,0)",
    width: width + "px",
    height: height - 10 + "px",
  })
}

// Animate sibling tabs from their previous position after React commits the reorder.
export function animateTabs(rail?: HTMLElement) {
  if (!rail || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
  const origins = Array.from(rail.querySelectorAll<HTMLElement>("[data-tab-id]"), (node) => ({
    node,
    left: node.getBoundingClientRect().left,
  }))
  requestAnimationFrame(() => {
    for (const { node, left } of origins) {
      if (!node.isConnected) continue
      const dx = left - node.getBoundingClientRect().left
      if (Math.abs(dx) > 1)
        node.animate([{ translate: dx + "px" }, { translate: "0px" }], { duration: 165, easing: "ease-out" })
    }
  })
}

export function landed() {
  requestAnimationFrame(() => {
    const cell = document.querySelector<HTMLElement>('.pane-cell[data-active="true"]')
    if (!cell) return
    cell.dataset.landed = ""
    window.setTimeout(() => delete cell.dataset.landed, 220)
  })
}
