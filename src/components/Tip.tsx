import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type ReactNode,
} from "react"
import { createPortal } from "react-dom"
import { tipIsInstant, tipMarkHidden, tipMarkShown, tipShowDelayMs } from "../lib/tipTiming"

export type TipPlacement = "top" | "bottom"

type TipButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  tip: string
  placement?: TipPlacement
  /** When false, hide any visible tip and block hover/focus reveals (e.g. open dropdown). */
  tipEnabled?: boolean
  children: ReactNode
}

type BubblePos = { left: number; top: number; shiftX: number }

/** Place by left edge (not centered `left`) so fixed layout width isn’t clipped at the viewport edge. */
function placeBubble(rect: DOMRect, placement: TipPlacement, bubbleWidth = 0): BubblePos {
  const gap = 8
  const pad = 8
  const center = rect.left + rect.width / 2
  const top = placement === "bottom" ? rect.bottom + gap : rect.top - gap
  // Optimistic width on first paint — real width is applied after mount remasure.
  const width = bubbleWidth > 0 ? bubbleWidth : 160
  let left = center - width / 2
  left = Math.min(window.innerWidth - pad - width, Math.max(pad, left))
  const shiftX = center - (left + width / 2)
  return { left, top, shiftX }
}

/** Accessible button with a styled hover tip (replaces native title tooltips). */
export function TipButton({
  tip,
  placement = "top",
  tipEnabled = true,
  className,
  children,
  type = "button",
  "aria-label": ariaLabel,
  onBlur,
  onClick,
  onFocus,
  onMouseEnter,
  onMouseLeave,
  onPointerDown,
  ...rest
}: TipButtonProps) {
  const tipId = useId()
  const hostRef = useRef<HTMLButtonElement>(null)
  const bubbleRef = useRef<HTMLSpanElement>(null)
  const delayRef = useRef<number | null>(null)
  const [open, setOpen] = useState(false)
  const [instant, setInstant] = useState(false)
  const [pos, setPos] = useState<BubblePos | null>(null)

  const clearDelay = useCallback(() => {
    if (delayRef.current != null) {
      window.clearTimeout(delayRef.current)
      delayRef.current = null
    }
  }, [])

  const updatePos = useCallback(() => {
    const node = hostRef.current
    if (!node) return
    const width = bubbleRef.current?.offsetWidth ?? 0
    setPos(placeBubble(node.getBoundingClientRect(), placement, width))
  }, [placement])

  const reveal = useCallback(() => {
    if (!tipEnabled) return
    const nextInstant = tipIsInstant()
    tipMarkShown(nextInstant)
    setInstant(nextInstant)
    const node = hostRef.current
    if (node) setPos(placeBubble(node.getBoundingClientRect(), placement, 0))
    setOpen(true)
  }, [placement, tipEnabled])

  const show = useCallback(() => {
    if (!tipEnabled) return
    clearDelay()
    const delay = tipShowDelayMs()
    if (delay <= 0) {
      reveal()
      return
    }
    delayRef.current = window.setTimeout(() => {
      delayRef.current = null
      reveal()
    }, delay)
  }, [clearDelay, reveal, tipEnabled])

  const hide = useCallback(() => {
    clearDelay()
    tipMarkHidden()
    setOpen(false)
  }, [clearDelay])

  useEffect(() => () => clearDelay(), [clearDelay])

  // Dismiss tip when the host opens a menu / disables tips (avoids overlapping dropdowns).
  useEffect(() => {
    if (!tipEnabled) hide()
  }, [tipEnabled, hide])

  // Remeasure after mount so edge clamping uses the real bubble width.
  useEffect(() => {
    if (!open) return
    updatePos()
  }, [open, tip, updatePos])

  useEffect(() => {
    if (!open) return
    const onScroll = () => updatePos()
    window.addEventListener("scroll", onScroll, true)
    window.addEventListener("resize", onScroll)
    return () => {
      window.removeEventListener("scroll", onScroll, true)
      window.removeEventListener("resize", onScroll)
    }
  }, [open, updatePos])

  const style: CSSProperties | undefined = pos
    ? {
        left: pos.left,
        top: pos.top,
        // Arrow tracks the trigger when the bubble is shifted to stay on-screen.
        ["--tip-shift" as string]: `${pos.shiftX}px`,
        transform: placement === "bottom" ? undefined : "translateY(-100%)",
      }
    : undefined

  return (
    <button
      {...rest}
      aria-describedby={open ? tipId : undefined}
      aria-label={ariaLabel ?? tip}
      className={["tip-host", `tip-${placement}`, className].filter(Boolean).join(" ")}
      onBlur={(event) => {
        hide()
        onBlur?.(event)
      }}
      onClick={(event) => {
        hide()
        onClick?.(event)
      }}
      onFocus={(event) => {
        show()
        onFocus?.(event)
      }}
      onMouseEnter={(event) => {
        show()
        onMouseEnter?.(event)
      }}
      onMouseLeave={(event) => {
        hide()
        onMouseLeave?.(event)
      }}
      onPointerDown={(event) => {
        // Clear tip before menus mount so the bubble never covers the dropdown.
        hide()
        onPointerDown?.(event)
      }}
      ref={hostRef}
      type={type}
    >
      {children}
      {open && pos
        ? createPortal(
            <span
              aria-hidden="true"
              className={["tip-bubble", "tip-fixed", `tip-${placement}`, instant ? "is-instant" : null]
                .filter(Boolean)
                .join(" ")}
              id={tipId}
              ref={bubbleRef}
              style={style}
            >
              {tip}
            </span>,
            document.body,
          )
        : null}
    </button>
  )
}

/** Quiet square icon control with styled tip — shared across chrome. */
export function IconTipButton({ className, ...rest }: TipButtonProps) {
  return <TipButton {...rest} className={["icon-button", className].filter(Boolean).join(" ")} />
}
