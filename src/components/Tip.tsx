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
  children: ReactNode
}

type BubblePos = { left: number; top: number }

function placeBubble(rect: DOMRect, placement: TipPlacement): BubblePos {
  const gap = 8
  const left = rect.left + rect.width / 2
  const top = placement === "bottom" ? rect.bottom + gap : rect.top - gap
  return { left, top }
}

/** Accessible button with a styled hover tip (replaces native title tooltips). */
export function TipButton({
  tip,
  placement = "top",
  className,
  children,
  type = "button",
  "aria-label": ariaLabel,
  onBlur,
  onFocus,
  onMouseEnter,
  onMouseLeave,
  ...rest
}: TipButtonProps) {
  const tipId = useId()
  const hostRef = useRef<HTMLButtonElement>(null)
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
    setPos(placeBubble(node.getBoundingClientRect(), placement))
  }, [placement])

  const reveal = useCallback(() => {
    const nextInstant = tipIsInstant()
    tipMarkShown(nextInstant)
    setInstant(nextInstant)
    updatePos()
    setOpen(true)
  }, [updatePos])

  const show = useCallback(() => {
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
  }, [clearDelay, reveal])

  const hide = useCallback(() => {
    clearDelay()
    tipMarkHidden()
    setOpen(false)
  }, [clearDelay])

  useEffect(() => () => clearDelay(), [clearDelay])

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
        transform: placement === "bottom" ? "translate(-50%, 0)" : "translate(-50%, -100%)",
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
