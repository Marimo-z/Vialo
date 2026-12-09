import { finalizeRenderedMarkdown, type RenderMarkdownOptions } from "./markdown"
import "./pdf.css"

type PdfOptions = RenderMarkdownOptions & {
  markdown: string
  title: string
  resolveImage: (src: string) => Promise<string>
  continueWithoutImages: (sources: string[]) => Promise<boolean>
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

/** Stage a snapshot outside the editor (which only renders its visible lines). */
export async function printMarkdown(options: PdfOptions) {
  if (preparing) return
  preparing = true
  releasePrevious?.()
  const article = document.createElement("article")
  article.className = "preview-article vialo-pdf"
  const previousTitle = document.title
  const cleanup = () => {
    window.removeEventListener("afterprint", cleanup)
    window.removeEventListener("pointerdown", cleanup, true)
    window.removeEventListener("keydown", cleanup, true)
    article.remove()
    document.documentElement.classList.remove("vialo-printing")
    if (releasePrevious === cleanup) {
      if (document.title === options.title) document.title = previousTitle
      releasePrevious = undefined
    }
  }
  try {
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

    // Fit wide display equations using font size so their glyphs stay vector text.
    for (const equation of article.querySelectorAll<HTMLElement>(".katex-display")) {
      const glyphs = equation.querySelector<HTMLElement>(".katex-html")
      const width = glyphs?.getBoundingClientRect().width ?? 0
      if (width > equation.clientWidth && equation.clientWidth > 0) {
        equation.style.fontSize = `${equation.clientWidth / width}em`
      }
    }

    document.documentElement.classList.add("vialo-printing")
    releasePrevious = cleanup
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
