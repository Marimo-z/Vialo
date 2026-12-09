import MarkdownIt from "markdown-it"
import { embedMermaid, findMathRanges, katexToHtml } from "../editor/diagrams"
import { readFrontMatter } from "../editor/frontmatter"
import { useWorkspace } from "../store"

const markdown = new MarkdownIt({
  // Keep raw HTML escaped for preview/export; live preview still parses safe <img> tags itself.
  html: false,
  linkify: true,
  breaks: false,
  typographer: false,
})

markdown.core.ruler.after("inline", "vialo_tasks", (state) => {
  const tokens = state.tokens
  for (let index = 2; index < tokens.length; index += 1) {
    if (tokens[index].type !== "inline") continue
    if (tokens[index - 1]?.type !== "paragraph_open" || tokens[index - 2]?.type !== "list_item_open") continue
    const children = tokens[index].children
    if (!children?.length || children[0].type !== "text") continue
    const match = /^\[([ xX])\]\s+/.exec(children[0].content)
    if (!match) continue
    children[0].content = children[0].content.slice(match[0].length)
    const token = new state.Token("vialo_task", "input", 0)
    token.meta = { checked: match[1].toLowerCase() === "x" }
    children.unshift(token)
  }
})

markdown.renderer.rules.vialo_task = (tokens, index) => {
  const checked = tokens[index].meta?.checked ? " checked" : ""
  return `<input type="checkbox" disabled${checked}> `
}

export type RenderMarkdownOptions = {
  inlineMath?: boolean
  blockMath?: boolean
  mermaidDiagrams?: boolean
}

type MathSlot = { token: string; tex: string; display: boolean }
type MermaidSlot = { token: string; source: string }

function resolveOptions(options?: RenderMarkdownOptions): Required<RenderMarkdownOptions> {
  return {
    inlineMath: options?.inlineMath !== false,
    blockMath: options?.blockMath !== false,
    mermaidDiagrams: options?.mermaidDiagrams !== false,
  }
}

export function workspaceRenderOptions(): RenderMarkdownOptions {
  const state = useWorkspace.getState()
  return {
    inlineMath: state.inlineMath,
    blockMath: state.blockMath,
    mermaidDiagrams: state.mermaidDiagrams,
  }
}

export function stripFrontMatter(source: string): { body: string; matter: string | null } {
  const normalized = source.replace(/\r\n/g, "\n").replace(/\r/g, "\n")
  const parsed = readFrontMatter(normalized)
  if (!parsed) return { body: normalized, matter: null }
  return { body: parsed.body, matter: parsed.matter }
}

type FenceHit = { from: number; to: number; info: string; body: string }

function findFences(source: string): FenceHit[] {
  const hits: FenceHit[] = []
  const openRe = /(?:^|\n)([ \t]{0,3})(`{3,}|~{3,})([^\n]*)\n/g
  let match: RegExpExecArray | null
  while ((match = openRe.exec(source))) {
    const marker = match[2]
    const info = (match[3] ?? "").trim().split(/\s+/)[0]?.toLowerCase() ?? ""
    const contentStart = match.index + match[0].length
    const closeRe = new RegExp(`\\n[ \\t]{0,3}${marker[0]}{${marker.length},}[ \\t]*(?:\\n|$)`)
    const relative = closeRe.exec(source.slice(contentStart))
    if (!relative) {
      openRe.lastIndex = contentStart
      continue
    }
    const lead = match[0].startsWith("\n") ? 1 : 0
    const from = match.index + lead
    const to = contentStart + relative.index + relative[0].length
    const body = source.slice(contentStart, contentStart + relative.index)
    hits.push({ from, to, info, body })
    openRe.lastIndex = to
  }
  return hits
}

function maskCode(source: string): string {
  let masked = source
  const fences = findFences(source)
  for (let index = fences.length - 1; index >= 0; index -= 1) {
    const fence = fences[index]
    masked = masked.slice(0, fence.from) + " ".repeat(fence.to - fence.from) + masked.slice(fence.to)
  }
  return masked.replace(/`[^`\n]*`/g, (code) => " ".repeat(code.length))
}

function takeSpecialFences(source: string, options: Required<RenderMarkdownOptions>, math: MathSlot[], mermaid: MermaidSlot[]): string {
  const fences = findFences(source)
  let text = source
  for (let index = fences.length - 1; index >= 0; index -= 1) {
    const fence = fences[index]
    if (options.mermaidDiagrams && fence.info === "mermaid") {
      const token = `VIALOMMD${mermaid.length}END`
      mermaid.push({ token, source: fence.body.replace(/\n$/, "") })
      text = text.slice(0, fence.from) + token + text.slice(fence.to)
      continue
    }
    if (options.blockMath && (fence.info === "math" || fence.info === "katex" || fence.info === "latex")) {
      const token = `VIALOMATH${math.length}END`
      math.push({ token, tex: fence.body.trim(), display: true })
      text = text.slice(0, fence.from) + token + text.slice(fence.to)
    }
  }
  return text
}

function takeDollarMath(source: string, options: Required<RenderMarkdownOptions>, math: MathSlot[]): string {
  if (!options.inlineMath && !options.blockMath) return source
  const ranges = findMathRanges(maskCode(source)).filter((range) => (range.display ? options.blockMath : options.inlineMath))
  let text = source
  for (let index = ranges.length - 1; index >= 0; index -= 1) {
    const range = ranges[index]
    const token = `VIALOMATH${math.length}END`
    math.push({ token, tex: range.tex, display: range.display })
    text = text.slice(0, range.from) + token + text.slice(range.to)
  }
  return text
}

function restoreSlots(html: string, math: MathSlot[], mermaid: MermaidSlot[]): string {
  let next = html
  for (const slot of math) {
    const inner = katexToHtml(slot.tex, slot.display)
    const rendered = slot.display
      ? `<div class="vp-math vp-math-block">${inner}</div>`
      : `<span class="vp-math vp-math-inline">${inner}</span>`
    next = next.replaceAll(`<p>${slot.token}</p>`, rendered)
    next = next.replaceAll(slot.token, rendered)
  }
  for (const slot of mermaid) {
    const rendered = `<div class="vp-mermaid" data-mermaid="${encodeURIComponent(slot.source)}"></div>`
    next = next.replaceAll(`<p>${slot.token}</p>`, rendered)
    next = next.replaceAll(slot.token, rendered)
  }
  return next
}

export function renderMarkdown(source: string, options?: RenderMarkdownOptions): string {
  const resolved = resolveOptions(options)
  const { body } = stripFrontMatter(source)
  const math: MathSlot[] = []
  const mermaid: MermaidSlot[] = []
  const withoutFences = takeSpecialFences(body, resolved, math, mermaid)
  const prepared = takeDollarMath(withoutFences, resolved, math)
  if (math.length) {
    if (typeof window !== "undefined") void import("katex/dist/katex.min.css").catch(() => undefined)
  }
  return restoreSlots(markdown.render(prepared), math, mermaid)
}

/** renderMarkdown plus awaited mermaid SVG, for export and copy-as-html. */
export async function finalizeRenderedMarkdown(source: string, options?: RenderMarkdownOptions): Promise<string> {
  return embedMermaid(renderMarkdown(source, options))
}
