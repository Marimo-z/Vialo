import { highlightTree } from "@lezer/highlight"
import { codeHighlighter, resolveCodeLanguage } from "../editor/codeHighlight"
import { EDITOR_FONTS, MONO_FONTS } from "../settings/appearance"
import { customFamily, loadImportedFont } from "../settings/fonts"
import type { Typography } from "./pdfPreferences"
import { finalizeRenderedMarkdown, type RenderMarkdownOptions } from "./markdown"
import "./pdf.css"

export type Layout = { width: number; height: number; top: number; bottom: number; left: number; right: number }
export type UpdatePage = (type: Typography, labels: Labels, layout: Layout) => Promise<void>
export type Labels = { title: string; date: string; numbers: boolean }

type PdfOptions = RenderMarkdownOptions & {
  typography?: Typography
  preview?: (update: UpdatePage, article: HTMLElement) => Promise<void>
  markdown: string
  title: string
  resolveImage: (src: string) => Promise<string>
  continueWithoutImages: (sources: string[]) => Promise<boolean>
}

// Escape every character of filenames before using them in CSS content.
function pageStyle(labels: Labels, layout: Layout) {
  const quote = (text: string) => '"' + Array.from(text, c => "\\" + c.codePointAt(0)!.toString(16) + " ").join("") + '"'
  const style = document.createElement("style")
  const font = "font: 9pt sans-serif; color: #555; content: "
  const dimensions = "size: " + layout.width + "mm " + layout.height + "mm; margin: " +
    [layout.top, layout.right, layout.bottom, layout.left].join("mm ") + "mm;"
  // macOS adds labels natively, so WebKit only needs the page dimensions.
  const boxes = /Mac/.test(navigator.platform) ? "" :
    "@top-left {" + font + (labels.title ? quote(labels.title.slice(0, 80)) : "none") + ";}" +
    "@top-right {" + font + (labels.date ? quote(labels.date) : "none") + ";}" +
    "@bottom-right {" + font + (labels.numbers ? 'counter(page) " / " counter(pages)' : "none") + ";}"
  style.textContent = "@page vialo-note {" + dimensions + boxes + "}"
  return style
}

let preparing = false
let releasePrevious: (() => void) | undefined

// An unreachable remote image must not hold the print dialog open indefinitely.
async function decodeImage(image: HTMLImageElement) {
  let timer: number | undefined
  try {
    await Promise.race([
      image.decode(),
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(reject, 15000)
      }),
    ])
    return true
  } catch {
    return false
  } finally {
    window.clearTimeout(timer)
  }
}

async function highlightCode(article: HTMLElement) {
  await Promise.all(Array.from(article.querySelectorAll("pre > code"), async code => {
    const name = Array.from(code.classList).find(c => c.startsWith("language-"))?.slice(9)
    const source = code.textContent ?? ""
    if (!name || !source || code.children.length || source.length > 200_000) return
    const language = resolveCodeLanguage(name)
    if (!language) return
    try {
      const { language: syntax } = await language.load()
      const fragment = document.createDocumentFragment()
      let end = 0
      highlightTree(syntax.parser.parse(source), codeHighlighter, (from, to, classes) => {
        const token = document.createElement("span")
        token.className = classes
        token.textContent = source.slice(from, to)
        fragment.append(source.slice(end, from), token)
        end = to
      })
      fragment.append(source.slice(end))
      code.replaceChildren(fragment)
    } catch { /* Keep the original source if an optional language cannot load. */ }
  }))
}

// Split extra-wide Markdown grids into column groups with a shared first
// column. Keep the original nodes for every subsequent paper/font change.
function tableLayout(article: HTMLElement) {
  const tables = Array.from(article.querySelectorAll<HTMLTableElement>(".md-table-wrap > table"))
  return () => {
    for (const table of tables) {
      const wrap = table.parentElement!
      wrap.querySelectorAll(":scope > .pdf-continuation").forEach(node => node.remove())
      table.hidden = false
      table.classList.remove("pdf-compact")
      const columns = table.rows[0]?.cells.length ?? 0
      const em = parseFloat(getComputedStyle(table).fontSize)
      if (!wrap.clientWidth || !em || columns < 2) continue
      const perColumn = wrap.clientWidth / em / columns
      // A single URL must not squeeze the other columns down to one glyph.
      table.style.setProperty("--pdf-col-floor", Math.min(6, perColumn * .68) + "em")
      if (perColumn >= 5) continue
      table.classList.add("pdf-compact")
      const limit = Math.max(2, Math.floor(wrap.clientWidth / em / 3.5))
      if (columns <= limit || table.querySelector("[colspan], [rowspan]")) continue
      table.hidden = true
      for (let start = 1; start < columns; start += limit - 1) {
        const part = table.cloneNode(true) as HTMLTableElement
        part.hidden = false
        part.style.setProperty("--pdf-col-floor", "2.4em")
        part.classList.add("pdf-continuation")
        for (const row of part.rows) {
          for (let i = row.cells.length - 1; i > 0; --i) {
            if (i < start || i >= start + limit - 1) row.deleteCell(i)
          }
        }
        wrap.append(part)
      }
    }
  }
}

/** Stage a snapshot outside the editor (which only renders its visible lines). */
export async function printMarkdown(options: PdfOptions) {
  if (preparing) return
  preparing = true
  releasePrevious?.()
  const article = document.createElement("article")
  article.className = "preview-article vialo-pdf"
  let boxes: HTMLStyleElement | undefined
  const previousTitle = document.title
  const cleanup = () => {
    window.removeEventListener("afterprint", cleanup)
    window.removeEventListener("pointerdown", cleanup, true)
    window.removeEventListener("keydown", cleanup, true)
    boxes?.remove()
    article.remove()
    document.documentElement.classList.remove("vialo-printing")
    if (releasePrevious === cleanup) {
      if (document.title === options.title) document.title = previousTitle
      releasePrevious = undefined
    }
  }
  async function applyTypography(typography: Typography) {
    const { editorFont, monoFont, fontSize, lineHeight } = typography
    const family = editorFont.startsWith("file:")
      ? await loadImportedFont(editorFont).catch(() => EDITOR_FONTS.default)
      : EDITOR_FONTS[editorFont] ?? customFamily(editorFont)
    article.style.setProperty("--font-editor", family)
    article.style.setProperty("--font-mono", MONO_FONTS[monoFont] ?? MONO_FONTS.default)
    article.style.setProperty("--editor-font-size", fontSize + "px")
    article.style.setProperty("--editor-line-height", String(lineHeight))
  }
  let fitTables: () => void
  function fitContent() {
    fitTables()
    const height = parseFloat(article.style.getPropertyValue("--pdf-short-block")) || 110
    for (const block of article.querySelectorAll("pre, table")) {
      block.classList.toggle("pdf-keep", block.getBoundingClientRect().height <= height * 96 / 25.4)
    }
    // Fit wide display equations using font size so their glyphs stay vector text.
    for (const equation of article.querySelectorAll<HTMLElement>(".katex-display")) {
      equation.style.fontSize = ""
      const glyphs = equation.querySelector<HTMLElement>(".katex-html")
      const width = glyphs?.getBoundingClientRect().width ?? 0
      if (width > equation.clientWidth && equation.clientWidth > 0) {
        equation.style.fontSize = `${equation.clientWidth / width}em`
      }
    }
  }
  const update: UpdatePage = async (type, next, layout) => {
    await applyTypography(type)
    article.style.width = layout.width - layout.left - layout.right + "mm"
    article.style.setProperty("--pdf-short-block", (layout.height - layout.top - layout.bottom) * .42 + "mm")
    article.style.setProperty("--pdf-max-height", layout.height - layout.top - layout.bottom - 2 + "mm")
    if (!article.isConnected) return
    boxes?.remove()
    boxes = pageStyle(next, layout)
    document.head.append(boxes)
    article.getBoundingClientRect()
    await document.fonts.ready
    fitContent()
  }
  try {
    if (options.typography) await applyTypography(options.typography)
    const template = document.createElement("template")
    template.innerHTML = await finalizeRenderedMarkdown(options.markdown, options)
    if (template.content.querySelector(".katex")) await import("katex/dist/katex.min.css")

    // Rewrite in an inert template: no requests against the app URL and no
    // string substitution of HTML attributes (including entity-escaped paths).
    const urls = new Map<string, Promise<string>>()
    const images = await Promise.all(Array.from(template.content.querySelectorAll("img"), async (image) => {
      const source = image.getAttribute("src") ?? ""
      try {
        const url = urls.get(source) ?? options.resolveImage(source)
        urls.set(source, url)
        image.src = await url
      } catch {
        image.removeAttribute("src") // Preserve alt text if a missing image is explicitly skipped.
      }
      return { image, source }
    }))
    article.append(template.content)
    await highlightCode(article)
    fitTables = tableLayout(article)
    document.body.append(article)
    article.getBoundingClientRect() // Start loading the actual KaTeX faces before fonts.ready.
    const [results] = await Promise.all([
      Promise.all(images.map(async ({ image, source }) => ({
        source, loaded: image.hasAttribute("src") && await decodeImage(image),
      }))),
      document.fonts.ready,
    ])
    const missing = [...new Set(results.filter(({ loaded }) => !loaded).map(({ source }) => source))]
    if (missing.length && !(await options.continueWithoutImages(missing))) {
      cleanup()
      return
    }

    fitContent()
    document.documentElement.classList.add("vialo-printing")
    releasePrevious = cleanup
    if (options.preview) {
      await options.preview(update, article)
      cleanup()
      return
    }
    document.title = options.title
    window.addEventListener("afterprint", cleanup, { once: true })
    // Some webviews open a nonblocking sheet and do not dispatch afterprint.
    // Keep the printable DOM alive until the user actually returns to the editor.
    window.addEventListener("pointerdown", cleanup, { capture: true, once: true })
    window.addEventListener("keydown", cleanup, { capture: true, once: true })
    await window.print()
  } catch (error) {
    cleanup()
    throw error
  } finally {
    preparing = false
  }
}
