import katexCss from "katex/dist/katex.min.css?raw"
import { currentLang } from "../i18n"
import { finalizeRenderedMarkdown, type RenderMarkdownOptions } from "./markdown"

const INLINE_LIMIT = 5 * 1024 * 1024

export { INLINE_LIMIT }

export type ExportCopy = {
  source: string
  fileName: string
}

export type ResolvedImage = {
  src: string
  copy?: ExportCopy
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    switch (character) {
      case "&":
        return "&amp;"
      case "<":
        return "&lt;"
      case ">":
        return "&gt;"
      case '"':
        return "&quot;"
      default:
        return "&#39;"
    }
  })
}

function replaceImages(html: string, map: Map<string, string>): string {
  return html.replace(/<img\b[^>]*>/g, (tag) => tag.replace(/\ssrc="([^"]*)"/, (_match, src: string) => ` src="${map.get(src) ?? src}"`))
}

function imageSources(html: string): string[] {
  const sources = new Set<string>()
  for (const tag of html.match(/<img\b[^>]*>/g) ?? []) {
    const match = /\ssrc="([^"]*)"/.exec(tag)
    if (match) sources.add(match[1])
  }
  return [...sources]
}

const exportCss = `
  :root { color-scheme: light; }
  body { margin: 0; background: #f6f1e8; color: #2c2c2c; }
  article { max-width: 720px; margin: 0 auto; padding: 56px 28px 96px; font: 18px/1.7 "Iowan Old Style", Palatino, "Palatino Linotype", "Songti SC", Georgia, serif; }
  h1, h2, h3, h4, h5, h6 { line-height: 1.3; font-weight: 650; margin: 1.35em 0 0.55em; }
  h1 { font-size: 1.85em; margin-top: 0.4em; padding-bottom: 0.35em; border-bottom: 1px solid #e4ddd3; text-align: center; }
  h2 { font-size: 1.4em; padding-bottom: 0.28em; border-bottom: 1px solid #e4ddd3; }
  h3 { font-size: 1.18em; }
  p, ul, ol { margin: 0.55em 0; }
  li { margin: 0.2em 0; }
  a { color: #1a6fb5; text-decoration: none; border-bottom: 1px solid rgba(26, 111, 181, 0.35); }
  code { font-family: "Cascadia Code", Consolas, ui-monospace, monospace; font-size: 0.88em; background: #f4efe6; padding: 0.1em 0.32em; border-radius: 4px; }
  pre { background: #ebe4d6; padding: 0.85em 1em; border-radius: 8px; border: 1px solid #e4ddd3; overflow: auto; margin: 0.85em 0; }
  pre code { background: transparent; padding: 0; }
  blockquote { margin: 0.85em 0; padding-left: 0.9em; border-left: 3px solid #e0620d; color: #4a433b; }
  table { border-collapse: collapse; width: 100%; margin: 0.85em 0; }
  th, td { border: 1px solid #e4ddd3; padding: 0.45em 0.7em; text-align: left; }
  img { max-width: 100%; vertical-align: middle; }
  p > img { display: inline-block; margin: 0.15em 0.35em 0.15em 0; }
  hr { border: 0; border-top: 1px solid #e4ddd3; margin: 1.4em 0; }
`

export async function buildExportDocument(options: {
  markdown: string
  title: string
  resolveImage: (src: string) => Promise<ResolvedImage>
  bare?: boolean
} & RenderMarkdownOptions): Promise<{ html: string; copies: ExportCopy[] }> {
  const body = await finalizeRenderedMarkdown(options.markdown, {
    inlineMath: options.inlineMath,
    blockMath: options.blockMath,
    mermaidDiagrams: options.mermaidDiagrams,
  })
  const hasMath = body.includes("katex")
  const copies: ExportCopy[] = []
  const map = new Map<string, string>()
  for (const src of imageSources(body)) {
    const resolved = await options.resolveImage(src)
    map.set(src, resolved.src)
    if (resolved.copy) copies.push(resolved.copy)
  }
  const language = currentLang() === "zh" ? "zh-CN" : "en"
  const mathCss = hasMath ? `\n${katexCss.replace(/<\/style/gi, "<\\/style")}` : ""
  const style = options.bare ? "" : `<style>${exportCss}${mathCss}</style>\n`
  const html = `<!DOCTYPE html>
<html lang="${language}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(options.title)}</title>
${style}</head>
<body>
<article>
${replaceImages(body, map)}
</article>
</body>
</html>`
  return { html, copies }
}
