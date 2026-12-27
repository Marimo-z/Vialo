/** Compact stroke icons shared by the format toolbar and editor context menu. */

import type { ReactNode } from "react"

type IconProps = { className?: string }

function Svg({ children, className }: IconProps & { children: ReactNode }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.7"
      viewBox="0 0 16 16"
    >
      {children}
    </svg>
  )
}

export function IconUndo() {
  return <Svg><path d="M5.5 2.5 2 6l3.5 3.5M2 6h8a4 4 0 0 1 0 8H6" /></Svg>
}

export function IconRedo() {
  return <Svg><path d="M10.5 2.5 14 6l-3.5 3.5M14 6H6a4 4 0 0 0 0 8h4" /></Svg>
}

export function IconParagraph({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M3 3.5h7.5M3 6.5h10M3 9.5h8.5M3 12.5h6" />
    </Svg>
  )
}

export function IconHeading({ level = 1, className }: IconProps & { level?: number }) {
  const label = `H${Math.min(6, Math.max(1, level))}`
  return (
    <svg aria-hidden="true" className={className} viewBox="0 0 16 16">
      <text
        fill="currentColor"
        fontFamily="ui-sans-serif, system-ui, sans-serif"
        fontSize={level >= 5 ? "8.5" : "9.5"}
        fontWeight="700"
        textAnchor="middle"
        x="8"
        y="11.2"
      >
        {label}
      </text>
    </svg>
  )
}

export function IconBullet({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M6.5 4h7M6.5 8h7M6.5 12h7" />
      <path d="M3.5 4h.01M3.5 8h.01M3.5 12h.01" strokeWidth="2.4" />
    </Svg>
  )
}

export function IconOrdered({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M6.5 4h7M6.5 8h7M6.5 12h7" />
      <path d="M3.2 3.2v.01M2.8 7.2h1.2l-1.2 1.6h1.4M2.8 11.2h1.3v.9H3.2v.9h.9" />
    </Svg>
  )
}

export function IconTask({ className }: IconProps) {
  return (
    <Svg className={className}>
      <rect height="4" rx="0.8" width="4" x="2.5" y="6" />
      <path d="m3.3 8 1 1 1.6-2" />
      <path d="M8 8h5.5" />
    </Svg>
  )
}

export function IconList({ className }: IconProps) {
  return <IconBullet className={className} />
}

export function IconAlertNote({ className }: IconProps) {
  return (
    <Svg className={className}>
      <circle cx="8" cy="8" r="5.2" />
      <path d="M8 5.2v.01M8 7.2v3.2" />
    </Svg>
  )
}

export function IconAlertTip({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M8 2.8a3.4 3.4 0 0 0-1.7 6.3c.10.0.1.5.5.9V12h2.4v-2c.2-.3.4-.6.5-.9A3.4 3.4 0 0 0 8 2.8z" />
      <path d="M6.6 13.2h2.8" />
    </Svg>
  )
}

export function IconAlertImportant({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M2.5 3.2h11v7.2H8.2L5.2 13v-2.6H2.5z" />
      <path d="M8 5.4v2.6M8 10.2h.01" />
    </Svg>
  )
}

export function IconAlertWarning({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="m8 2.5 5.5 10H2.5L8 2.5z" />
      <path d="M8 6.5v2.8M8 11.2h.01" />
    </Svg>
  )
}

export function IconAlertCaution({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M5.2 2.5h5.6L13.5 5.2v5.6l-2.7 2.7H5.2L2.5 10.8V5.2z" />
      <path d="M8 5.4v3M8 10.8h.01" />
    </Svg>
  )
}

export function IconBold({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M4.5 3.5h4a2.25 2.25 0 0 1 0 4.5h-4v-4.5z" />
      <path d="M4.5 8h4.75a2.4 2.4 0 0 1 0 4.8H4.5V8z" />
    </Svg>
  )
}

export function IconItalic({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M7 3.5h5.5M3.5 12.5H9" />
      <path d="M9.5 3.5 6.5 12.5" />
    </Svg>
  )
}

export function IconStrike({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M3.5 8h9" />
      <path d="M5 5.2c.6-1.2 1.8-1.9 3.2-1.9 2 0 3.3 1.1 3.3 2.7 0 .7-.3 1.3-.8 1.8M11 10.7c-.6 1.1-1.8 1.8-3.2 1.8-2.1 0-3.5-1.2-3.5-2.9" />
    </Svg>
  )
}

export function IconInlineCode({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="m5.5 4.5-3 3.5 3 3.5M10.5 4.5l3 3.5-3 3.5" />
    </Svg>
  )
}

export function IconLink({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M7 8.5a2.5 2.5 0 0 0 3.6.2l1.4-1.4a2.5 2.5 0 1 0-3.5-3.5L7.8 4.5" />
      <path d="M9 7.5a2.5 2.5 0 0 0-3.6-.2L4 8.7a2.5 2.5 0 1 0 3.5 3.5l.7-.7" />
    </Svg>
  )
}

export function IconQuote({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M3.5 3.5v9" />
      <path d="M6.5 5.5h5.5v3.2c0 1.5-1 2.5-2.6 2.5H8" />
    </Svg>
  )
}

export function IconAlert({ className }: IconProps) {
  return <IconAlertWarning className={className} />
}

export function IconTable({ className }: IconProps) {
  return (
    <Svg className={className}>
      <rect height="10" rx="1.2" width="11" x="2.5" y="3" />
      <path d="M2.5 6.5h11M2.5 9.5h11M6.5 3v10M9.5 3v10" />
    </Svg>
  )
}

export function IconCodeBlock({ className }: IconProps) {
  return (
    <Svg className={className}>
      <rect height="10" rx="1.5" width="12" x="2" y="3" />
      <path d="m5.5 6.2 1.6 1.8-1.6 1.8M9 9.8h1.8" />
    </Svg>
  )
}

export function IconMath({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M3.5 4.5h4.2M5.6 4.5 3.8 12M4.8 8.5h3" />
      <path d="m10 5 3 6M13 5l-3 6" />
    </Svg>
  )
}

export function IconImage({ className }: IconProps) {
  return (
    <Svg className={className}>
      <rect height="10" rx="1.5" width="12" x="2" y="3" />
      <path d="m3.5 11.5 3-3.2 2.2 2.2 1.6-1.6 2.2 2.6" />
      <circle cx="5.5" cy="6.2" r="1" />
    </Svg>
  )
}

export function IconRule({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M2.5 8h11" />
      <path d="M4.5 5.5h7M4.5 10.5h7" opacity="0.45" />
    </Svg>
  )
}

export function IconAi({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="m8 2 1.1 3.2H12.5L9.7 7.2l1.1 3.3L8 8.5l-2.8 2 1.1-3.3L3.5 5.2h3.4L8 2z" />
      <path d="M12.5 11.5 13 13l1.5.5-1.5.5-.5 1.5-.5-1.5-1.5-.5 1.5-.5.5-1.5z" />
    </Svg>
  )
}
