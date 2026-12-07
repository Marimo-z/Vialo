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
