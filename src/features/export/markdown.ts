import { tableCellSize } from "../editor/tableLayout"
import { enableInlineImages } from "../editor/inlineImages"
import { ALERT_LABELS, alertSvg, isAlertKind, parseAlertKind } from "../editor/alerts"
import { katexToHtml } from "../editor/katex"
import { embedMermaid } from "../editor/diagrams"
import { readFrontMatter } from "../editor/frontmatter"
import { sanitizePreviewHtml } from "../editor/htmlPreview"
import { createOutlineParser, parseOutline, renderToc } from "../editor/outline"
import { markdownForImageExport } from "../../shared/lib/noteResources"
import { useWorkspace } from "../workspace/store"

const markdown = createOutlineParser()
markdown.set({ html: true })
enableInlineImages(markdown)
markdown.renderer.rules.html_block = (tokens, index) => sanitizePreviewHtml(tokens[index].content)
markdown.renderer.rules.html_inline = (tokens, index) => sanitizePreviewHtml(tokens[index].content)

markdown.core.ruler.after("block", "vialo_alerts", (state) => {
  const tokens = state.tokens
  for (let index = 0; index < tokens.length; index += 1) {
    if (tokens[index].type !== "blockquote_open") continue
    let inline = -1
    for (let cursor = index + 1; cursor < tokens.length; cursor += 1) {
      if (tokens[cursor].type === "blockquote_close" && tokens[cursor].level === tokens[index].level) break
      if (tokens[cursor].type === "inline") {
        inline = cursor
        break
      }
    }
    if (inline < 0) continue
    const kind = parseAlertKind(tokens[inline].content)
    if (!kind || !isAlertKind(kind)) continue
    tokens[index].attrSet("class", `markdown-alert markdown-alert-${kind.toLowerCase()}`)
    tokens[index].attrSet("data-alert", kind)
    const stripped = tokens[inline].content.replace(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*/i, "")
    tokens[inline].content = stripped.replace(/^\n/, "")
    const children = tokens[inline].children
    if (children?.[0]?.type === "text") {
      children[0].content = children[0].content.replace(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*/i, "")
      if (children[0].content === "" && children[1]?.type === "softbreak") {
        children.splice(0, 2)
      } else if (children[0].content.startsWith("\n")) {
        children[0].content = children[0].content.slice(1)
      }
    }
    if (
      !tokens[inline].content.trim() &&
      tokens[inline - 1]?.type === "paragraph_open" &&
      tokens[inline + 1]?.type === "paragraph_close"
    ) {
      tokens.splice(inline - 1, 3)
    }
    const title = new state.Token("html_block", "", 0)
    title.content = `<p class="markdown-alert-title">${alertSvg(kind)} ${ALERT_LABELS[kind]}</p>\n`
    tokens.splice(index + 1, 0, title)
  }
})

markdown.renderer.rules.blockquote_open = (tokens, index, options, _env, self) => {
  if (tokens[index].attrGet("data-alert")) return `<div${self.renderAttrs(tokens[index])}>\n`
  return self.renderToken(tokens, index, options)
}

markdown.renderer.rules.blockquote_close = (tokens, index, options, _env, self) => {
  let depth = 0
  for (let cursor = index; cursor >= 0; cursor -= 1) {
    if (tokens[cursor].type === "blockquote_close") depth += 1
    if (tokens[cursor].type === "blockquote_open") {
      depth -= 1
      if (depth === 0) {
        if (tokens[cursor].attrGet("data-alert")) return "</div>\n"
        break
      }
    }
  }
  return self.renderToken(tokens, index, options)
}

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

// Scroll wide tables without display:block on <table> (that clips the right border).
const defaultTableOpen = markdown.renderer.rules.table_open ?? ((tokens, index, options, _env, self) => self.renderToken(tokens, index, options))
const defaultTableClose = markdown.renderer.rules.table_close ?? ((tokens, index, options, _env, self) => self.renderToken(tokens, index, options))
markdown.renderer.rules.table_open = (tokens, index, options, env, self) => {
  const line = tokens[index].attrGet("data-preview-line")
  if (line) tokens[index].attrs = (tokens[index].attrs ?? []).filter(([name]) => name !== "data-preview-line")
  const mark = line ? ` data-preview-line="${line}"` : ""
  return `<div class="md-table-wrap"${mark}>\n${defaultTableOpen(tokens, index, options, env, self)}`
}
markdown.renderer.rules.table_close = (tokens, index, options, env, self) =>
  `${defaultTableClose(tokens, index, options, env, self)}</div>\n`

// Standalone blocks such as fences have custom renderers that ignore token attributes.
for (const type of ["fence", "code_block", "vialo_math_block", "vialo_toc", "html_block"]) {
  const render = markdown.renderer.rules[type]!
  markdown.renderer.rules[type] = (tokens, index, options, env, self) => {
    const html = render(tokens, index, options, env, self)
    const line = tokens[index].attrGet("data-preview-line")
    return line ? html.replace(/^([ \t]*<[a-z][\w-]*)/i, '$1 data-preview-line="' + line + '"') : html
  }
}

export function renderMarkdown(source: string, options?: RenderMarkdownOptions): string {
  return renderDocument(source, options, false).html
}

export function renderPreview(source: string, options?: RenderMarkdownOptions) {
  return renderDocument(source, options, true)
}

function renderDocument(source: string, options: RenderMarkdownOptions | undefined, preview: boolean) {
  // Outline stays on html:false so heading text/slugs match the sidebar.
  const outline = parseOutline(source)
  const { tokens, env, firstLine } = parseOutline(source, markdown)
  let headingIndex = 0
  for (const [index, token] of tokens.entries()) {
    if (preview && (token.type === "th_open" || token.type === "td_open")) {
      const size = tableCellSize(tokens[index + 1]?.content ?? "")
      if (size) token.attrSet("data-cell-size", size)
    }
    if (preview && token.map && token.level === 0 && token.nesting !== -1 && token.type !== "inline") {
      token.attrSet("data-preview-line", String(firstLine + token.map[0]))
    }
    if (token.type !== "heading_open") continue
    const heading = outline.headings[headingIndex++]
    if (heading) token.attrSet("id", heading.slug)
  }
  const html = markdown.renderer.render(tokens, markdown.options, {
    ...env,
    headings: outline.headings,
    options: resolveOptions(options),
  })
  return { html, headings: outline.headings }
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
