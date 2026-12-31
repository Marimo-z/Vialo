import { enableCjkStrong } from "./cjkStrong"
import MarkdownIt from "markdown-it"
import type Token from "markdown-it/lib/token.mjs"
import { t } from "../../shared/i18n"
import { readFrontMatter } from "./frontmatter"
import { markdownMath } from "./markdownMath"

export type Heading = {
  level: number
  text: string
  line: number
  pos: number
}

export type AnchoredHeading = Heading & { slug: string }

export const isTocLine = (line: string) => /^ {0,3}\[toc\][ \t]*$/i.test(line)

// Use block tokens for both headings and standalone TOC markers. A fence,
// indented code, escaped marker or inline example must never become navigation.
export function createOutlineParser() {
  const md = new MarkdownIt({ html: false, linkify: true })
  enableCjkStrong(md)
  md.use(markdownMath)
  md.block.ruler.before("reference", "vialo_toc", (state, line, _end, silent) => {
    if (state.level !== 0 || state.sCount[line] >= 4) return false
    const raw = state.src.slice(state.bMarks[line], state.eMarks[line])
    if (!isTocLine(raw)) return false
    if (!silent) {
      state.line = line + 1
      state.push("vialo_toc", "nav", 0).map = [line, state.line]
    }
    return true
  }, { alt: ["paragraph", "reference"] })
  return md
}

const parser = createOutlineParser()

function plainText(tokens: Token[]): string {
  return tokens.map((token) => {
    if (token.type === "softbreak" || token.type === "hardbreak") return " "
    if (token.children) return plainText(token.children)
    return token.content
  }).join("")
}

function slugBase(text: string) {
  return text.normalize("NFC").toLowerCase().trim().replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, "").replace(/\s+/g, "-")
}

export function decodeFragment(fragment: string) {
  try { return decodeURIComponent(fragment).normalize("NFC") } catch { return fragment }
}

export function parseOutline(source: string, md = parser) {
  const normalized = source.replace(/\r\n?/g, "\n")
  const matter = readFrontMatter(normalized)
  const start = matter?.to ?? 0
  const body = normalized.slice(start)
  const firstLine = 1 + (normalized.slice(0, start).match(/\n/g)?.length ?? 0)
  const offsets = [start]
  for (let pos = body.indexOf("\n"); pos !== -1; pos = body.indexOf("\n", pos + 1)) offsets.push(start + pos + 1)

  const env = {}
  const tokens = md.parse(body, env)
  const headings: AnchoredHeading[] = []
  const tocLines: number[] = []
  const sections = new Map<string, { from: number; to: number }>()
  let previousSection: { from: number; to: number } | undefined
  const ids = new Set<string>()
  const suffixes = new Map<string, number>()
  tokens.forEach((token, index) => {
    if (!token.map) return
    const line = firstLine + token.map[0]
    if (token.type === "vialo_toc") tocLines.push(line)
    if (token.type !== "heading_open") return
    if (token.level === 0 && previousSection) {
      previousSection.to = offsets[token.map[0]]
      previousSection = undefined
    }
    const text = plainText(tokens[index + 1]?.children ?? []).trim()
    if (!text) return
    const base = slugBase(text) || "section"
    let slug = base
    let n = suffixes.get(base) ?? 0
    while (ids.has(slug)) slug = `${base}-${++n}`
    suffixes.set(base, n)
    ids.add(slug)
    token.attrSet("id", slug)
    headings.push({ text, slug, line, pos: offsets[token.map[0]], level: Number(token.tag.slice(1)) })
    if (token.level === 0) {
      previousSection = { from: offsets[token.map[1]] ?? normalized.length, to: normalized.length }
      sections.set(slug, previousSection)
    }
  })
  return { tokens, env, headings, tocLines, sections, firstLine }
}

/** Trim separator lines without losing Markdown indentation or hard-break spaces. */
export function sectionBody(source: string, bounds: { from: number; to: number }) {
  const body = source.slice(bounds.from, bounds.to)
  const trimmedEnd = body.trimEnd()
  if (!trimmedEnd) return null
  const leading = body.match(/^(?:[ \t]*\n)*/)?.[0].length ?? 0
  const trailing = body.indexOf("\n", trimmedEnd.length)
  return { from: bounds.from + leading, to: trailing < 0 ? bounds.to : bounds.from + trailing }
}

export function extractOutline(markdown: string): Heading[] {
  return parseOutline(markdown).headings.map(({ level, text, line, pos }) => ({ level, text, line, pos }))
}

/** Render a real nested list, even if a document skips heading levels. */
export function renderToc(headings: AnchoredHeading[]) {
  const escape = parser.utils.escapeHtml
  type Entry = { heading: AnchoredHeading; children: Entry[] }
  const roots: Entry[] = []
  const stack: Entry[] = []
  for (const heading of headings) {
    while (stack.length && stack[stack.length - 1].heading.level >= heading.level) stack.pop()
    const entry: Entry = { heading, children: [] }
    const siblings = stack[stack.length - 1]?.children ?? roots
    siblings.push(entry)
    stack.push(entry)
  }
  const list = (items: Entry[]): string => `<ul>${items.map(({ heading, children }) =>
    `<li><a href="#${escape(heading.slug)}">${escape(heading.text)}</a>${children.length ? list(children) : ""}</li>`,
  ).join("")}</ul>`
  return `<nav class="vp-toc" aria-label="${escape(t("insertToc"))}">${roots.length ? list(roots) : escape(t("emptyOutline"))}</nav>`
}

export function outlineHasChildren(headings: Heading[], index: number): boolean {
  const current = headings[index]
  const next = headings[index + 1]
  return !!current && !!next && next.level > current.level
}

/** A heading is hidden when any stricter ancestor is collapsed. */
export function outlineIsVisible(headings: Heading[], index: number, collapsed: ReadonlySet<number>): boolean {
  const current = headings[index]
  if (!current) return false
  let floor = current.level
  for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
    const parent = headings[cursor]
    if (parent.level >= floor) continue
    if (collapsed.has(parent.pos)) return false
    floor = parent.level
    if (floor <= 1) break
  }
  return true
}
