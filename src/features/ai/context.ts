import { parseOutline, sectionBody } from "../editor/outline"
import { CONTEXT_CHAR_LIMIT, type AiContextMode } from "./types"

export type ResolvedContext = {
  mode: AiContextMode
  text: string
  chars: number
  truncated: boolean
  /** True when selection mode was requested but selection is empty. */
  missingSelection: boolean
}

/** Prefer text around the caret when the whole document exceeds the limit. */
export function aroundCaret(document: string, cursor: number, limit = CONTEXT_CHAR_LIMIT): {
  text: string
  truncated: boolean
} {
  const doc = document ?? ""
  if (doc.length <= limit) return { text: doc, truncated: false }
  const pos = Math.max(0, Math.min(cursor || 0, doc.length))
  const from = Math.max(0, Math.min(doc.length - limit, pos - Math.floor(limit * 0.55)))
  const to = from + limit
  return { text: doc.slice(from, to), truncated: true }
}

export function resolveContext(options: {
  contextMode: AiContextMode
  selection: string
  document: string
  cursor: number
  limit?: number
}): ResolvedContext {
  const limit = options.limit ?? CONTEXT_CHAR_LIMIT
  if (options.contextMode === "none") {
    return { mode: "none", text: "", chars: 0, truncated: false, missingSelection: false }
  }
  if (options.contextMode === "selection") {
    const selection = options.selection.trim()
    if (!selection) {
      return { mode: "selection", text: "", chars: 0, truncated: false, missingSelection: true }
    }
    if (selection.length <= limit) {
      return {
        mode: "selection",
        text: selection,
        chars: selection.length,
        truncated: false,
        missingSelection: false,
      }
    }
    return {
      mode: "selection",
      text: selection.slice(0, limit),
      chars: limit,
      truncated: true,
      missingSelection: false,
    }
  }

  if (options.contextMode === "paragraph" || options.contextMode === "section") {
    const { document: doc, cursor } = options
    let from = 0
    let to = doc.length
    if (options.contextMode === "paragraph") {
      from = cursor === 0 ? 0 : doc.lastIndexOf("\n", cursor - 1) + 1
      const end = doc.indexOf("\n", cursor)
      to = end < 0 ? doc.length : end
      const boundary = /^(?:\s*$| {0,3}(?:#{1,6}(?:\s|$)|[-*+] |\d+[.)] |>|~~~|\x60\x60\x60))/
      if (!boundary.test(doc.slice(from, to))) {
        while (from > 0) {
          const previous = from === 1 ? 0 : doc.lastIndexOf("\n", from - 2) + 1
          if (boundary.test(doc.slice(previous, from - 1))) break
          from = previous
        }
        while (to < doc.length) {
          const next = doc.indexOf("\n", to + 1)
          const stop = next < 0 ? doc.length : next
          if (boundary.test(doc.slice(to + 1, stop))) break
          to = stop
        }
      }
    } else {
      const { headings, sections } = parseOutline(doc)
      const heading = headings.filter(item => item.pos <= cursor && sections.has(item.slug)).pop()
      const body = heading && sectionBody(doc, sections.get(heading.slug)!)
      from = body?.from ?? 0
      to = body?.to ?? 0
    }
    const clipped = aroundCaret(doc.slice(from, to), cursor - from, limit)
    return { ...clipped, mode: options.contextMode, chars: clipped.text.length, missingSelection: !clipped.text.trim() }
  }

  const clipped = aroundCaret(options.document, options.cursor, limit)
  return {
    mode: "document",
    text: clipped.text,
    chars: clipped.text.length,
    truncated: clipped.truncated,
    missingSelection: false,
  }
}

export function describeContext(resolved: ResolvedContext): { kind: string; detail: string } | null {
  if (resolved.mode === "none") return null
  if (resolved.missingSelection) return { kind: "selection", detail: "0" }
  const count = resolved.chars.toLocaleString()
  return {
    kind: resolved.mode,
    detail: resolved.truncated ? `${count}*` : count,
  }
}
