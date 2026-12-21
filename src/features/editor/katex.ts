import katex from "katex"
import { escapeHtml } from "./diagrams"

export function katexToHtml(tex: string, displayMode: boolean): string {
  try {
    return katex.renderToString(tex, { throwOnError: false, displayMode, output: "html" })
  } catch {
    return escapeHtml(tex)
  }
}
