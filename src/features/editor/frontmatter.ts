import { Transaction } from "@codemirror/state"
import type { EditorView } from "@codemirror/view"

export type FrontMatterFields = {
  title: string
  tags: string
  date: string
}

export type FrontMatterDoc = FrontMatterFields & {
  from: number
  to: number
  matter: string
  body: string
  tagsBracket: boolean
}

function unquote(value: string): string {
  const trimmed = value.trim()
  if (trimmed.length < 2) return trimmed
  const quote = trimmed[0]
  if ((quote === '"' || quote === "'") && trimmed.endsWith(quote)) {
    return trimmed.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, "\\")
  }
  return trimmed
}

function parseTags(raw: string): { text: string; bracket: boolean } {
  const value = unquote(raw)
  if (value.startsWith("[") && value.endsWith("]")) {
    const text = value
      .slice(1, -1)
      .split(",")
      .map((part) => unquote(part))
      .filter(Boolean)
      .join(", ")
    return { text, bracket: true }
  }
  return { text: value, bracket: false }
}

function formatYamlValue(value: string): string {
  if (!value) return ""
  if (/[:#\n]/.test(value) || /^\s|\s$/.test(value) || value.startsWith('"') || value.startsWith("'")) {
    return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`
  }
  return value
}

export function splitTags(text: string): string[] {
  return [...new Set(text.split(/[,，]/).map(part => part.trim()).filter(Boolean))]
}

function formatTags(text: string, bracket: boolean): string {
  const parts = splitTags(text)
  if (!parts.length) return ""
  const joined = parts.join(", ")
  return bracket ? `[${joined}]` : joined
}

/** Parse a leading YAML front matter block. Returns null when the document has none. */
export function readFrontMatter(source: string): FrontMatterDoc | null {
  if (!source.startsWith("---")) return null
  const firstBreak = source.indexOf("\n")
  if (firstBreak < 0 || source.slice(0, firstBreak).trim() !== "---") return null
  let pos = firstBreak + 1
  while (pos <= source.length) {
    const nextBreak = source.indexOf("\n", pos)
    const lineEnd = nextBreak === -1 ? source.length : nextBreak
    const line = source.slice(pos, lineEnd)
    if (line.trim() === "---") {
      const matter = source.slice(firstBreak + 1, pos).replace(/\n$/, "")
      const to = nextBreak === -1 ? source.length : nextBreak + 1
      const fields: FrontMatterFields = { title: "", tags: "", date: "" }
      let tagsBracket = false
      for (const row of matter ? matter.split("\n") : []) {
        const match = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(row)
        if (!match) continue
        const key = match[1]
        if (key === "title") fields.title = unquote(match[2])
        if (key === "date") fields.date = unquote(match[2])
        if (key === "tags") {
          const tags = parseTags(match[2])
          fields.tags = tags.text
          tagsBracket = tags.bracket
        }
      }
      return { from: 0, to, matter, body: source.slice(to), tagsBracket, ...fields }
    }
    if (nextBreak === -1) return null
    pos = nextBreak + 1
  }
  return null
}

/** Rewrite title, tags, and date inside the existing front matter block. Other keys stay put. */
export function writeFrontMatter(source: string, fields: FrontMatterFields): string {
  const current = readFrontMatter(source)
  if (!current) return source
  const lines = current.matter ? current.matter.split("\n") : []
  const wanted = {
    title: fields.title.trim(),
    tags: fields.tags.trim(),
    date: fields.date.trim(),
  }
  const seen = new Set<string>()
  const next = lines
    .map((line) => {
      const match = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line)
      if (!match) return line
      const key = match[1]
      if (key !== "title" && key !== "tags" && key !== "date") return line
      seen.add(key)
      if (wanted[key] === current[key]) return line
      const value = key === "tags" ? formatTags(wanted.tags, current.tagsBracket || match[2].includes("[")) : formatYamlValue(wanted[key])
      if (!value) return null
      return `${key}: ${value}`
    })
    .filter((line): line is string => line !== null)
  for (const key of ["title", "tags", "date"] as const) {
    if (seen.has(key)) continue
    const value = key === "tags" ? formatTags(wanted[key], current.tagsBracket) : formatYamlValue(wanted[key])
    if (!value) continue
    next.push(`${key}: ${value}`)
  }
  const matter = next.join("\n")
  const block = `---\n${matter}${matter ? "\n" : ""}---\n`
  return block + current.body
}

export function applyFrontMatterFields(view: EditorView, fields: FrontMatterFields): boolean {
  const source = view.state.doc.toString()
  const current = readFrontMatter(source)
  if (!current) return false
  const next = writeFrontMatter(source, fields)
  if (next === source) return false
  const rebuilt = readFrontMatter(next)
  if (!rebuilt) return false
  view.dispatch({
    changes: { from: current.from, to: current.to, insert: next.slice(rebuilt.from, rebuilt.to) },
    scrollIntoView: false,
    annotations: Transaction.userEvent.of("input"),
  })
  return true
}
