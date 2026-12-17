import { moveMenuFocus } from "../lib/menuKeys"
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
    const opener = document.activeElement
    const node = menu.current
    node?.focus({ preventScroll: true })
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected && node?.contains(document.activeElement)) {
        opener.focus({ preventScroll: true })
      }
    }
  }, [])

  useLayoutEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.isComposing || event.defaultPrevented || !menu.current) return
      if (event.key === "Tab") { onClose(); return }
      if (event.key === "Escape") {
        event.preventDefault()
        onClose()
        return
      }
      moveMenuFocus(event, menu.current)
    }
    window.addEventListener("keydown", onKey)
    window.addEventListener("blur", onClose)
    return () => {
      window.removeEventListener("keydown", onKey)
      window.removeEventListener("blur", onClose)
    }
  }, [onClose])

  return (
    <>
      <button aria-label="Close menu" className="menu-backdrop" onMouseDown={event => event.preventDefault()} onClick={onClose} type="button" />
      <div
        className={`menu is-open origin-${box.origin}${className ? ` ${className}` : ""}`}
        ref={menu}
        tabIndex={-1}
        style={{ left: box.left, top: box.top, minWidth }}
      >
        {children}
      </div>
    </>
  )
}
