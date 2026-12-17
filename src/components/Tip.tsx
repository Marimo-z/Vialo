import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type ReactNode,
} from "react"
import { createPortal } from "react-dom"
import { tipIsInstant, tipMarkHidden, placeBubble, tipShowDelayMs } from "../lib/tipTiming"

export type TipPlacement = "top" | "bottom"

type TipButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  tip: string
  placement?: TipPlacement
  /** When false, hide any visible tip and block hover/focus reveals (e.g. open dropdown). */
  tipEnabled?: boolean
  children: ReactNode
}

type BubblePos = ReturnType<typeof placeBubble>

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
    setPos(placeBubble(node.getBoundingClientRect(), placement, width, bubbleRef.current?.offsetHeight))
  }, [placement])

  const visible = useRef(false)
  const reveal = useCallback(() => {
    if (!tipEnabled) return
    const nextInstant = tipIsInstant()
    visible.current = true
    setInstant(nextInstant)
    const node = hostRef.current
    if (node) setPos(placeBubble(node.getBoundingClientRect(), placement, 0))
    setOpen(true)
  }, [placement, tipEnabled])

  const cancel = useRef<AbortController | null>(null)
  const hide = useCallback(() => {
    cancel.current?.abort()
    cancel.current = null
    clearDelay()
    if (visible.current) tipMarkHidden()
    visible.current = false
    setOpen(false)
  }, [clearDelay])

  const show = useCallback(() => {
    if (!tipEnabled || cancel.current) return
    const controller = new AbortController()
    cancel.current = controller
    const { signal } = controller
    for (const type of ["scroll", "resize", "blur", "pointerdown", "dragstart", "keydown"]) {
      window.addEventListener(type, hide, { capture: type === "scroll", signal })
    }
    const delay = tipShowDelayMs()
    if (!delay) reveal()
    else delayRef.current = window.setTimeout(reveal, delay)
  }, [hide, reveal, tipEnabled])

  useEffect(() => () => {
    clearDelay()
    cancel.current?.abort()
  }, [clearDelay])

  // Dismiss tip when the host opens a menu / disables tips (avoids overlapping dropdowns).
  useEffect(() => {
    if (!tipEnabled) hide()
  }, [tipEnabled, hide])

  // Measure before paint so the tooltip never flashes on the wrong side.
  useLayoutEffect(() => {
    if (!open) return
    updatePos()
  }, [open, tip, updatePos])

  const style: CSSProperties | undefined = pos
    ? {
        left: pos.left,
        top: pos.top,
        // Arrow tracks the trigger when the bubble is shifted to stay on-screen.
        ["--tip-shift" as string]: `${pos.shiftX}px`,
        transform: pos.bottom ? undefined : "translateY(-100%)",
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
        if (event.currentTarget.matches(":focus-visible")) show()
        onFocus?.(event)
      }}
      onMouseEnter={(event) => {
        if (!event.buttons) show()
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
              className={["tip-bubble", "tip-fixed", pos.bottom ? "tip-bottom" : "tip-top", instant ? "is-instant" : null]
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
