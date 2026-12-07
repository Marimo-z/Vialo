import type { ButtonHTMLAttributes, ReactNode } from "react"

type TipButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  tip: string
  children: ReactNode
}

/** Accessible button with a styled hover tip (replaces native title tooltips). */
export function TipButton({ tip, className, children, type = "button", ...rest }: TipButtonProps) {
  return (
    <button {...rest} className={["tip-host", className].filter(Boolean).join(" ")} type={type}>
      {children}
      <span aria-hidden="true" className="tip-bubble">
        {tip}
      </span>
    </button>
  )
}
