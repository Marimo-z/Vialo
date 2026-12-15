import type { SVGProps } from "react"

type IconProps = SVGProps<SVGSVGElement>

function base(props: IconProps) {
  return {
    "aria-hidden": true as const,
    fill: "none",
    stroke: "currentColor",
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    strokeWidth: 1.7,
    viewBox: "0 0 16 16",
    ...props,
  }
}

export function IconPlus(props: IconProps) {
  return (
    <svg {...base({ strokeWidth: 1.8, ...props })}>
      <path d="M8 3.5v9M3.5 8h9" />
    </svg>
  )
}

export function IconTest(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M4.2 2.5h7.6v2.2L8.8 8.2v4.3L7.2 13.5V8.2L4.2 4.7V2.5z" />
      <path d="M5.2 4.2h5.6" />
    </svg>
  )
}

export function IconEdit(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M3 12.5 3.8 9.2 11.2 1.8l2.1 2.1L5.9 11.3 3 12.5z" />
      <path d="M9.8 3.2 11.9 5.3" />
    </svg>
  )
}

export function IconTrash(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M3.5 4.5h9M6 4.5V3h4v1.5M5 4.5l.6 8h4.8l.6-8" />
    </svg>
  )
}

export function IconSettings(props: IconProps) {
  return (
    <svg {...base({ strokeWidth: 1.6, ...props })}>
      <path d="M6.6 1.8h2.8l.3 1.6a4.8 4.8 0 0 1 1.2.7l1.5-.6 1.4 1.4-.6 1.5c.3.4.5.8.7 1.2l1.6.3v2.8l-1.6.3a4.8 4.8 0 0 1-.7 1.2l.6 1.5-1.4 1.4-1.5-.6a4.8 4.8 0 0 1-1.2.7l-.3 1.6H6.6l-.3-1.6a4.8 4.8 0 0 1-1.2-.7l-1.5.6-1.4-1.4.6-1.5a4.8 4.8 0 0 1-.7-1.2L1.1 9.4V6.6l1.6-.3c.2-.4.4-.8.7-1.2l-.6-1.5 1.4-1.4 1.5.6c.4-.3.8-.5 1.2-.7l.3-1.6z" />
      <circle cx="8" cy="8" r="2.1" />
    </svg>
  )
}

export function IconAiConfig(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M2 4.5h5m3 0h4M2 8h2m3 0h7M2 11.5h7m3 0h2" />
      <circle cx="8.5" cy="4.5" r="1.5" />
      <circle cx="5.5" cy="8" r="1.5" />
      <circle cx="10.5" cy="11.5" r="1.5" />
    </svg>
  )
}

export function IconClose(props: IconProps) {
  return (
    <svg {...base({ strokeWidth: 1.8, ...props })}>
      <path d="M4.2 4.2 11.8 11.8M11.8 4.2 4.2 11.8" />
    </svg>
  )
}

export function IconChevronLeft(props: IconProps) {
  return (
    <svg {...base({ strokeWidth: 1.8, ...props })}>
      <path d="M9.8 3.6 5.4 8l4.4 4.4" />
    </svg>
  )
}

export function IconChevronRight(props: IconProps) {
  return (
    <svg {...base({ strokeWidth: 1.8, ...props })}>
      <path d="M6.2 3.6 10.6 8 6.2 12.4" />
    </svg>
  )
}

export function IconHelp(props: IconProps) {
  return (
    <svg {...base({ strokeWidth: 1.6, ...props })}>
      <circle cx="8" cy="8" r="6.2" />
      <path d="M6.4 6.2a1.7 1.7 0 0 1 3.3.7c0 1.1-1.1 1.5-1.6 2.1-.3.3-.4.6-.4 1" />
      <circle cx="8" cy="11.4" fill="currentColor" r="0.7" stroke="none" />
    </svg>
  )
}
