import { embedMermaid, katexToHtml } from "../editor/diagrams"
import { readFrontMatter } from "../editor/frontmatter"
import { sanitizePreviewHtml } from "../editor/htmlPreview"
import { createOutlineParser, parseOutline, renderToc } from "../editor/outline"
import { markdownForImageExport } from "../lib/noteResources"
import { useWorkspace } from "../store"

const markdown = createOutlineParser()
markdown.set({ html: true })
markdown.renderer.rules.html_block = (tokens, index) => sanitizePreviewHtml(tokens[index].content)
markdown.renderer.rules.html_inline = (tokens, index) => sanitizePreviewHtml(tokens[index].content)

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

function mathHtml(tex: string, display: boolean, tag: "span" | "div") {
  if (typeof window !== "undefined") void import("katex/dist/katex.min.css").catch(() => undefined)
  return `<${tag} class="vp-math vp-math-${display ? "block" : "inline"}">${katexToHtml(tex.trim(), display)}</${tag}>`
}

// Render the original tokens: replacing fenced blocks with strings before parsing
// would lose line maps and could swallow a heading immediately after a fence.
const defaultFence = markdown.renderer.rules.fence!
markdown.renderer.rules.fence = (tokens, index, options, env, self) => {
  const { info, content } = tokens[index]
  const lang = info.trim().split(/\s+/, 1)[0].toLowerCase()
  if (env.options.mermaidDiagrams && lang === "mermaid") {
    return `<div class="vp-mermaid" data-mermaid="${encodeURIComponent(content.replace(/\n$/, ""))}"></div>\n`
  }
  if (env.options.blockMath && /^(math|katex|latex)$/.test(lang)) return mathHtml(content, true, "div") + "\n"
  return defaultFence(tokens, index, options, env, self)
}

markdown.renderer.rules.vialo_math_block = (tokens, index, _options, env) => {
  const tex = tokens[index].content
  return env.options.blockMath ? mathHtml(tex, true, "div") + "\n" : `<p>$$${markdown.utils.escapeHtml(tex)}$$</p>\n`
}
markdown.renderer.rules.vialo_math_inline = (tokens, index, _options, env) => {
  const { markup, content } = tokens[index]
  const display = markup === "$$"
  return (display ? env.options.blockMath : env.options.inlineMath)
    ? mathHtml(content, display, "span")
    : markdown.utils.escapeHtml(markup + content + markup)
}
markdown.renderer.rules.vialo_toc = (_tokens, _index, _options, env) => renderToc(env.headings) + "\n"

export function renderMarkdown(source: string, options?: RenderMarkdownOptions): string {
  // Outline stays on html:false so heading text/slugs match the sidebar.
  const outline = parseOutline(source)
  const { tokens, env } = parseOutline(source, markdown)
  let headingIndex = 0
  for (const token of tokens) {
    if (token.type !== "heading_open") continue
    const heading = outline.headings[headingIndex++]
    if (heading) token.attrSet("id", heading.slug)
  }
  return markdown.renderer.render(tokens, markdown.options, {
    ...env,
    headings: outline.headings,
    options: resolveOptions(options),
  })
}

/** renderMarkdown plus awaited mermaid SVG, for export and copy-as-html. */
export async function finalizeRenderedMarkdown(source: string, options?: RenderMarkdownOptions): Promise<string> {
  const { markdown: prepared, slots } = markdownForImageExport(source)
  let html = renderMarkdown(prepared, options)
  if (slots.size) html = html.replace(/<img src="([^"]*)" alt=""\s*\/?>/g, (tag, key: string) => {
    const image = slots.get(key)
    if (!image) return tag
    const escape = markdown.utils.escapeHtml
    const attrs = Object.entries({ alt: "", ...image.attrs })
      .map(([name, value]) => ` ${name}="${escape(value)}"`).join("")
    return `<img src="${escape(image.src)}"${attrs}>`
  })
  return embedMermaid(html)
}
