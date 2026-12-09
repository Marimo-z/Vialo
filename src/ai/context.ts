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
  const before = Math.floor(limit * 0.55)
  const after = limit - before
  let from = Math.max(0, pos - before)
  let to = Math.min(doc.length, pos + after)
  // Snap to nearby newlines so we don't cut mid-line when possible.
  const leftBreak = doc.lastIndexOf("\n", from)
  if (leftBreak > from - 80 && leftBreak >= 0) from = leftBreak + 1
  const rightBreak = doc.indexOf("\n", to)
  if (rightBreak >= 0 && rightBreak < to + 80) to = rightBreak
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
