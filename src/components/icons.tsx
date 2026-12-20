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
    <svg {...base({ strokeWidth: 1.8, viewBox: "0 0 24 24", ...props })}>
      <circle cx="12" cy="12" r="3" />
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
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

export function IconRefresh(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M13.5 6a5.7 5.7 0 1 0 .1 3.8M13.5 2.3V6H9.8" />
    </svg>
  )
}
