import type { AiContextMode, AiMode, AiPolishKind, AiPromptKey, AiPrompts } from "./types"

export const DEFAULT_PROMPTS: Record<AiPromptKey, string> = {
  chat: "You are a helpful writing assistant embedded in a Markdown editor. Prefer concise, practical answers. When asked to draft or edit, return Markdown ready to insert.",
  write:
    "You are a writing assistant for a Markdown note app. Write clear Markdown. Prefer complete, usable draft text. Return only Markdown unless the user asks otherwise.",
  polish:
    "Polish the following Markdown for clarity and flow. Keep meaning, structure, and language. Return only the revised Markdown.",
  concise:
    "Rewrite the following Markdown to be more concise. Keep meaning and language. Return only the revised Markdown.",
  formal:
    "Rewrite the following Markdown in a more formal tone. Keep meaning and language. Return only the revised Markdown.",
  expand:
    "Expand the following Markdown with helpful detail while staying faithful to the author's intent. Keep language. Return only the revised Markdown.",
  fix: "Fix grammar, spelling, and awkward phrasing in the following Markdown. Do not change meaning. Return only the revised Markdown.",
}

export const PROMPT_KEYS: AiPromptKey[] = ["chat", "write", "polish", "concise", "formal", "expand", "fix"]

function promptKeyFor(mode: AiMode, polish?: AiPolishKind): AiPromptKey {
  if (mode === "polish") return polish ?? "polish"
  if (mode === "write") return "write"
  return "chat"
}

export function systemPromptFor(mode: AiMode, polish?: AiPolishKind, overrides?: AiPrompts): string {
  const key = promptKeyFor(mode, polish)
  const custom = overrides?.[key]?.trim()
  if (custom) return custom
  return DEFAULT_PROMPTS[key]
}

export function resolvePrompts(overrides?: AiPrompts | null): Record<AiPromptKey, string> {
  const next = { ...DEFAULT_PROMPTS }
  if (!overrides) return next
  for (const key of PROMPT_KEYS) {
    const value = overrides[key]?.trim()
    if (value) next[key] = value
  }
  return next
}

export function buildUserContent(options: {
  prompt: string
  contextMode: AiContextMode
  selection: string
  document: string
  truncated: boolean
}): string {
  const parts: string[] = []
  if (options.contextMode === "selection" && options.selection.trim()) {
    const fenceLength = (options.selection.match(/`{3,}/g) ?? [])
      .reduce((length, run) => Math.max(length, run.length + 1), 3)
    const fence = "`".repeat(fenceLength)
    parts.push("Selected text:\n" + fence + "md\n" + options.selection + "\n" + fence)
  } else if (options.contextMode === "document" && options.document.trim()) {
    const note = options.truncated
      ? "Document excerpt near the cursor (truncated):\n```md\n"
      : "Current document:\n```md\n"
    parts.push(note + options.document.trim() + "\n```")
  }
  if (options.prompt.trim()) parts.push(options.prompt.trim())
  return parts.join("\n\n") || options.prompt
}

export const CONTINUE_PROMPT =
  "Continue writing from the cursor. Match tone, voice, and Markdown style. Return only the continuation — no preamble."

export function truncateContext(text: string, limit: number): { text: string; truncated: boolean } {
  if (text.length <= limit) return { text, truncated: false }
  return { text: text.slice(0, limit), truncated: true }
}
