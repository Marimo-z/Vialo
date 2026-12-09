import { useLayoutEffect, useRef, useState, type ReactNode } from "react"
import { placeMenu, type MenuAnchor } from "../lib/placeMenu"

type FloatingMenuProps = {
  anchor: MenuAnchor
  prefer?: "above" | "below"
  minWidth?: number
  className?: string
  onClose: () => void
  children: ReactNode
}

export function FloatingMenu({
  anchor,
  prefer = "below",
  minWidth = 188,
  className,
  onClose,
  children,
}: FloatingMenuProps) {
  const menu = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState(() => placeMenu(anchor, minWidth, 160, prefer))

  useLayoutEffect(() => {
    const node = menu.current
    if (!node) return
    const { width, height } = node.getBoundingClientRect()
    const next = placeMenu(anchor, Math.max(width, minWidth), height, prefer)
    setBox((prev) => (prev.left === next.left && prev.top === next.top && prev.origin === next.origin ? prev : next))
  }, [anchor, minWidth, prefer])

  useLayoutEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])

  return (
    <>
      <button aria-label="Close menu" className="menu-backdrop" onClick={onClose} type="button" />
      <div
        className={`menu is-open origin-${box.origin}${className ? ` ${className}` : ""}`}
        ref={menu}
        style={{ left: box.left, top: box.top, minWidth }}
      >
        {children}
      </div>
    </>
  )
}
