import { currentLang } from "../i18n"
import { renderMarkdown } from "./markdown"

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
  article { max-width: 720px; margin: 0 auto; padding: 64px 24px 96px; font: 18px/1.7 "Iowan Old Style", Palatino, "Palatino Linotype", "Songti SC", Georgia, serif; }
  h1, h2, h3, h4, h5, h6 { line-height: 1.25; font-weight: 650; }
  h1 { font-size: 2rem; } h2 { font-size: 1.5rem; } h3 { font-size: 1.25rem; }
  a { color: #e0620d; }
  code { font-family: "Cascadia Code", Consolas, ui-monospace, monospace; font-size: 0.88em; background: #f4efe6; padding: 0.05em 0.28em; border-radius: 4px; }
  pre { background: #f4efe6; padding: 0.9em 1em; border-radius: 8px; overflow: auto; }
  pre code { background: transparent; padding: 0; }
  blockquote { margin: 1em 0; padding-left: 0.9em; border-left: 3px solid #e0620d; }
  table { border-collapse: collapse; width: 100%; }
  th, td { border: 1px solid #e4ddd3; padding: 0.35em 0.6em; text-align: left; }
  img { max-width: 100%; }
  hr { border: 0; border-top: 1px solid #e4ddd3; }
`

export async function buildExportDocument(options: {
  markdown: string
  title: string
  resolveImage: (src: string) => Promise<ResolvedImage>
  bare?: boolean
}): Promise<{ html: string; copies: ExportCopy[] }> {
  const body = renderMarkdown(options.markdown)
  const copies: ExportCopy[] = []
  const map = new Map<string, string>()
  for (const src of imageSources(body)) {
    const resolved = await options.resolveImage(src)
    map.set(src, resolved.src)
    if (resolved.copy) copies.push(resolved.copy)
  }
  const language = currentLang() === "zh" ? "zh-CN" : "en"
  const style = options.bare ? "" : `<style>${exportCss}</style>\n`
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
