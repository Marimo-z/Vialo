// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { api } from "../../shared/api"
import { printMarkdown } from "./pdf"
import { resolvePdfImage } from "./pdfAction"

const print = vi.fn()
const decode = vi.fn()
const options = () => ({
  markdown: "# 可搜索正文\n\n![图](assets/a&b.png)\n\n公式 $E=mc^2$\n\n| 表头 |\n| --- |\n| 末行 |",
  title: "笔记",
  resolveImage: vi.fn(async (_src: string) => "https://asset.localhost/image.png"),
  continueWithoutImages: vi.fn(async (_missing: string[]) => false),
})

beforeEach(() => {
  vi.stubGlobal("print", print.mockReset())
  Object.defineProperty(HTMLImageElement.prototype, "decode", { configurable: true, value: decode.mockReset().mockResolvedValue(undefined) })
  Object.defineProperty(document, "fonts", { configurable: true, value: { ready: Promise.resolve() } })
  document.title = "Vialo"
})
afterEach(() => {
  window.dispatchEvent(new Event("afterprint"))
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe("PDF print snapshot", () => {
  it("keeps centered README images and linked badges in HTML blocks", async () => {
    const config = options()
    await printMarkdown({ ...config, markdown: [
      '<p align="center">',
      '  <img src="logo.svg" width="88" alt="Logo" />',
      '  <a href="#about"><img alt="Badge" src="https://example.org/badge" /></a>',
      '</p>',
    ].join("\n") })
    const article = document.querySelector(".vialo-pdf")!
    expect(article.innerHTML).not.toContain("vialo-image-")
    expect(article.querySelector("p[align=center] img")?.getAttribute("width")).toBe("88")
    expect(article.querySelector("a img")?.getAttribute("alt")).toBe("Badge")
    expect(config.resolveImage).toHaveBeenCalledTimes(2)
  })

  it("prints a local HTML image with the same dimensions as HTML export", async () => {
    const config = options()
    await printMarkdown({ ...config, markdown: '<img src="assets/photo.png" width="120" alt="配图">' })
    expect(config.resolveImage).toHaveBeenCalledWith("assets/photo.png")
    const image = document.querySelector<HTMLImageElement>('.vialo-pdf img[alt="配图"]')
    expect(image?.width).toBe(120)
    expect(print).toHaveBeenCalledOnce()
  })

  it("uses the shared renderer and waits for images and fonts before printing", async () => {
    let imageReady!: () => void
    let fontsReady!: () => void
    decode.mockReturnValue(new Promise<void>((resolve) => { imageReady = resolve }))
    Object.defineProperty(document, "fonts", { value: { ready: new Promise<void>((resolve) => { fontsReady = resolve }) } })
    const config = options()
    const job = printMarkdown(config)
    await vi.waitFor(() => expect(decode).toHaveBeenCalledOnce())
    const article = document.querySelector(".vialo-pdf")!
    expect(config.resolveImage).toHaveBeenCalledWith("assets/a&b.png")
    expect(article.querySelector("img")?.src).toBe("https://asset.localhost/image.png")
    expect(article.querySelector("h1")?.textContent).toBe("可搜索正文")
    expect(article.querySelector(".katex")).not.toBeNull()
    expect(article.querySelector("thead")?.textContent).toContain("表头")
    expect(article.querySelector("tbody")?.textContent).toContain("末行")
    await printMarkdown(config) // repeated click while resources are loading
    expect(document.querySelectorAll(".vialo-pdf")).toHaveLength(1)
    imageReady()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(print).not.toHaveBeenCalled()
    fontsReady()
    await job
    expect(print).toHaveBeenCalledOnce()
    expect(document.title).toBe("笔记")
    expect(document.documentElement.classList.contains("vialo-printing")).toBe(true)
    window.dispatchEvent(new Event("afterprint")) // both save and cancel end here
    expect(document.title).toBe("Vialo")
    expect(document.querySelector(".vialo-pdf")).toBeNull()
    expect(document.documentElement.classList.contains("vialo-printing")).toBe(false)
  })

  it("names failed images, can cancel cleanly, and allows an explicit partial print", async () => {
    decode.mockRejectedValue(new Error("not available"))
    const config = options()
    await printMarkdown(config)
    expect(config.continueWithoutImages).toHaveBeenCalledWith(["assets/a&b.png"])
    expect(print).not.toHaveBeenCalled()
    expect(document.querySelector(".vialo-pdf")).toBeNull()
    config.continueWithoutImages.mockResolvedValue(true)
    await printMarkdown(config)
    expect(print).toHaveBeenCalledOnce()
    window.dispatchEvent(new Event("pointerdown")) // webview without afterprint
    expect(document.querySelector(".vialo-pdf")).toBeNull()
  })

  it("honors math settings and restores the editor if the print API fails", async () => {
    const failure = new Error("printer unavailable")
    print.mockImplementation(() => {
      expect(document.querySelector(".vialo-pdf .katex")).toBeNull()
      expect(document.querySelector(".vialo-pdf")?.textContent).toContain("$E=mc^2$")
      throw failure
    })
    await expect(printMarkdown({ ...options(), inlineMath: false })).rejects.toBe(failure)
    expect(document.querySelector(".vialo-pdf")).toBeNull()
    expect(document.title).toBe("Vialo")
  })

  it("reports native lookup failures once without issuing a request to the app origin", async () => {
    const config = options()
    config.resolveImage.mockRejectedValue(new Error("missing"))
    await printMarkdown({ ...config, markdown: "![first](missing.png) ![second](missing.png)" })
    expect(config.resolveImage).toHaveBeenCalledOnce()
    expect(config.continueWithoutImages).toHaveBeenCalledWith(["missing.png"])
    expect(decode).not.toHaveBeenCalled()
    expect(print).not.toHaveBeenCalled()
  })

  it("preserves encoded filenames and SVG fragments for the native asset bridge", async () => {
    const expose = vi.spyOn(api, "exposeImage").mockImplementation(async path => path)
    vi.spyOn(api, "imageSrc").mockReturnValue("http://asset.localhost/content")
    await expect(resolvePdfImage("C:/notes/drafts", "../图%23%2520.svg?v=2#logo"))
      .resolves.toBe("http://asset.localhost/content?v=2#logo")
    expect(expose).toHaveBeenCalledWith("C:/notes/图#%20.svg")
    await expect(resolvePdfImage("", "https://example.test/a.png?x=1&y=2"))
      .resolves.toBe("https://example.test/a.png?x=1&y=2")
    expect(expose).toHaveBeenCalledOnce()
  })
})
