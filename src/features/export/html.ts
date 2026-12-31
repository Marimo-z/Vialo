import katexCss from "katex/dist/katex.min.css?raw"
import { htmlLang } from "../../shared/i18n"
import { decodeHtmlAttribute, type ImageEdit } from "../../shared/lib/noteResources"
import { finalizeRenderedMarkdown, type RenderMarkdownOptions } from "./markdown"

export type ExportCopy = {
  source: string
  fileName: string
}

export type ResolvedImage = {
  src: string
  copy?: ExportCopy
  suffix?: string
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
  .markdown-alert { margin: 0.9em 0; padding: 0.55em 0.9em 0.55em 0.95em; border-left: 3px solid #0969da; color: #24292f; }
  .markdown-alert-note { border-left-color: #0969da; }
  .markdown-alert-tip { border-left-color: #1a7f37; }
  .markdown-alert-important { border-left-color: #8250df; }
  .markdown-alert-warning { border-left-color: #9a6700; }
  .markdown-alert-caution { border-left-color: #cf222e; }
  .markdown-alert-title { display: flex; align-items: center; gap: 0.4em; margin: 0 0 0.35em; font-weight: 700; }
  .markdown-alert-note .markdown-alert-title { color: #0969da; }
  .markdown-alert-tip .markdown-alert-title { color: #1a7f37; }
  .markdown-alert-important .markdown-alert-title { color: #8250df; }
  .markdown-alert-warning .markdown-alert-title { color: #9a6700; }
  .markdown-alert-caution .markdown-alert-title { color: #cf222e; }
  .markdown-alert > :last-child { margin-bottom: 0; }
  table { border-collapse: collapse; width: 100%; margin: 0.85em 0; }
  th, td { border: 1px solid #e4ddd3; padding: 0.45em 0.7em; text-align: left; }
  img { max-width: 100%; height: auto; vertical-align: middle; border-radius: 12px; }
  p > img { display: inline-block; margin: 0.15em 0.35em 0.15em 0; }
  p[align="center"] > img:only-child:not([width]) { display: block; width: 100%; margin: 0.35em auto; }
  hr { border: 0; border-top: 1px solid #e4ddd3; margin: 1.4em 0; }
`

export async function buildExportDocument(options: {
  markdown: string
  title: string
  resolveImage: (src: string) => Promise<ResolvedImage>
  bare?: boolean
  dark?: boolean
  sourceMath?: boolean
} & RenderMarkdownOptions): Promise<{ html: string; copies: ExportCopy[]; images: ImageEdit[] }> {
  const sourceMath = options.bare && options.sourceMath
  const body = await finalizeRenderedMarkdown(options.markdown, {
    inlineMath: sourceMath ? false : options.inlineMath,
    blockMath: sourceMath ? false : options.blockMath,
    mermaidDiagrams: options.mermaidDiagrams,
  })
  const palette = options.dark ? "body,article{background:#1d2025;color:#e6e7eb} a{color:#94caff} pre,code,th{background:#2c3139;color:inherit} blockquote{color:#b7c2cb}" : ""
  const hasMath = body.includes("katex")
  const copies: ExportCopy[] = []
  const images: ImageEdit[] = []
  const language = htmlLang()
  const mathCss = hasMath ? `\n${katexCss.replace(/<\/style/gi, "<\\/style")}` : ""
  const style = options.bare ? "" : `<style>${exportCss}${palette}${mathCss}</style>\n`
  let html = `<!DOCTYPE html>
<html lang="${language}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(options.title)}</title>
${style}</head>
<body>
<article>
`
  const cache = new Map<string, ResolvedImage>()
  const names = new Map<string, string>(), used = new Set<string>()
  let last = 0
  for (const match of body.matchAll(/<img\b[^>]*?\ssrc="([^"]*)"/g)) {
    const raw = match[1], src = decodeHtmlAttribute(raw)
    let resolved = cache.get(src)
    if (!resolved) {
      resolved = await options.resolveImage(src)
      cache.set(src, resolved)
    }
    const end = match.index! + match[0].length - 1
    html += body.slice(last, end - raw.length)
    if (resolved.copy) {
      const { source, fileName } = resolved.copy
      let name = names.get(source)
      if (!name) {
        const dot = fileName.lastIndexOf("."), stem = dot > 0 ? fileName.slice(0, dot) : fileName
        const ext = dot > 0 ? fileName.slice(dot) : ""
        name = fileName
        for (let n = 2; used.has(name.toLowerCase()); n++) name = `${stem}-${n}${ext}`
        names.set(source, name)
        used.add(name.toLowerCase())
        copies.push({ source, fileName: name })
      }
      const replacement = escapeHtml(`assets/${encodeURIComponent(name)}`)
      images.push({ from: html.length, to: html.length + replacement.length, source })
      html += replacement + escapeHtml(resolved.suffix ?? "")
    } else {
      html += escapeHtml(resolved.src)
    }
    last = end
  }
  html += `${body.slice(last)}
</article>
</body>
</html>`
  return { html, copies, images }
}
