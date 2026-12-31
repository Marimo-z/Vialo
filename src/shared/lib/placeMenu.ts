export type MenuAnchor = {
  left: number
  top: number
  right: number
  bottom: number
  width: number
  height: number
}

export type MenuPlacement = {
  left: number
  top: number
  origin: "top" | "bottom"
}

const PAD = 8
export const FLYOUT_GAP = 4

export function placeMenu(anchor: MenuAnchor, width: number, height: number, prefer: "above" | "below" = "below"): MenuPlacement {
  const vw = globalThis.innerWidth
  const vh = globalThis.innerHeight
  let left = Math.min(Math.max(PAD, anchor.left), vw - width - PAD)

  const spaceBelow = vh - anchor.bottom - PAD
  const spaceAbove = anchor.top - PAD
  const openAbove =
    prefer === "above"
      ? spaceAbove >= height || spaceAbove >= spaceBelow
      : spaceBelow < height && spaceAbove > spaceBelow

  if (openAbove) {
    const top = Math.max(PAD, anchor.top - height - 6)
    return { left, top, origin: "bottom" }
  }
  const top = Math.min(anchor.bottom + 6, vh - height - PAD)
  return { left, top: Math.max(PAD, top), origin: "top" }
}

export function rectFromEvent(target: HTMLElement): MenuAnchor {
  const rect = target.getBoundingClientRect()
  return {
    left: rect.left,
    top: rect.top,
    right: rect.right,
    bottom: rect.bottom,
    width: rect.width,
    height: rect.height,
  }
}

export function anchorFromPoint(x: number, y: number): MenuAnchor {
  return { left: x, top: y, right: x, bottom: y, width: 0, height: 0 }
}

/** Place a flyout beside a trigger, flipping/clamping so it stays in the viewport. */
export function placeFlyout(
  trigger: Pick<DOMRect, "left" | "right" | "top" | "bottom">,
  width: number,
  height: number,
): { left: number; top: number } {
  const vw = globalThis.innerWidth
  const vh = globalThis.innerHeight
  let left = trigger.right + FLYOUT_GAP
  if (left + width > vw - PAD) {
    left = Math.max(PAD, trigger.left - FLYOUT_GAP - width)
  }
  let top = trigger.top
  if (top + height > vh - PAD) {
    top = Math.max(PAD, vh - height - PAD)
  }
  if (top < PAD) top = PAD
  return { left, top }
}
