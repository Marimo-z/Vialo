import { describe, expect, it } from "vitest"
import { buildExportDocument } from "./html"
import { renderMarkdown } from "./markdown"

describe("renderMarkdown", () => {
  it("renders the writing subset and escapes raw HTML", () => {
    const html = renderMarkdown(
      "# Hello\n\n**bold** and ~~gone~~\n\n- [x] done\n\n<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n",
    )
    expect(html).toContain("<h1>Hello</h1>")
    expect(html).toContain("<strong>bold</strong>")
    expect(html).toContain("<s>gone</s>")
    expect(html).toContain('type="checkbox"')
    expect(html).toContain("checked")
    expect(html).toContain("&lt;script&gt;")
    expect(html).not.toContain("<script>")
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;")
    expect(html).not.toContain("<img src=x")
    expect(html).toContain("<table>")
    expect(html).toContain("<td>1</td>")
  })

  it("keeps local image sources for the exporter", () => {
    const html = renderMarkdown("![Plot](assets/plot.png)\n")
    expect(html).toContain('src="assets/plot.png"')
    expect(html).toContain('alt="Plot"')
  })
})

describe("buildExportDocument", () => {
  it("inlines small images and records copies for large ones", async () => {
    const document = await buildExportDocument({
      markdown: "![Small](assets/small.png)\n\n![Big](assets/big.png)\n",
      title: "Note <1>",
      resolveImage: async (src) => {
        if (src.endsWith("small.png")) return { src: "data:image/png;base64,aaa" }
        return { src: "assets/big.png", copy: { source: "C:/notes/assets/big.png", fileName: "big.png" } }
      },
    })
    expect(document.html).toContain("<title>Note &lt;1&gt;</title>")
    expect(document.html).toContain('src="data:image/png;base64,aaa"')
    expect(document.html).toContain('src="assets/big.png"')
    expect(document.copies).toEqual([{ source: "C:/notes/assets/big.png", fileName: "big.png" }])
  })

  it("can export bare HTML without embedded styles", async () => {
    const document = await buildExportDocument({
      markdown: "# Hello\n",
      title: "Bare",
      bare: true,
      resolveImage: async (src) => ({ src }),
    })
    expect(document.html).toContain("<h1>Hello</h1>")
    expect(document.html).not.toContain("<style>")
  })
})
