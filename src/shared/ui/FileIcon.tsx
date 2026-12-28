import { isImage } from "../textFiles"

const marks: Record<string, string> = {
  txt: "M4.8 7.4h6.4M4.8 9.6h6.4M4.8 11.8h4",
  log: "M4.6 8l1.8 1.8-1.8 1.8M8 11.6h3",
  json: "M6.6 7c-1.6 0 0 2.5-2 2.5 2 0 .4 2.5 2 2.5M9.4 7c1.6 0 0 2.5 2 2.5-2 0-.4 2.5-2 2.5",
  ini: "M5 8h6M5 11h6M7 7v2M9 10v2",
  yaml: "M5 7.5h3M7 9.6h4M7 11.7h4",
}

export function FileIcon({ path }: { path?: string | null }) {
  const ext = path?.split(".").pop()?.toLowerCase() ?? "md"
  return (
    <svg aria-hidden="true" className="tree-icon is-file" width="16" height="16" viewBox="0 0 16 16"
      fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" strokeLinecap="round">
      <path d="M3 2.5a1 1 0 0 1 1-1h5.5L13 5v8.5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1zM9.5 1.5V5H13" />
      <path d={isImage(path) ? "M4.6 11.7l2.1-2.5 1.5 1.5 1.4-1.6 1.8 2.6zM6 7.3h.1" : marks[ext === "yml" ? "yaml" : ext] ?? "M5 11.8V7.4l3 3 3-3v4.4"} />
    </svg>
  )
}
