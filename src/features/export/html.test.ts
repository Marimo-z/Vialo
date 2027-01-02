/** @vitest-environment jsdom */
import { describe, expect, it } from "vitest"
import { buildExportDocument } from "./html"
import { renderMarkdown, renderPreview, stripFrontMatter } from "./markdown"

describe("renderMarkdown", () => {
  it("renders a single themed thumbnail in preview tables without sizing the column as prose", () => {
    const article = document.createElement("article")
    const source = '| 图鉴 | 示例 |\n| :---: | --- |\n| <picture><source media="(prefers-color-scheme: light)" srcset="light.png"><img src="default.png" width="175"></picture> | `<img src="code.png">` |'
    article.innerHTML = renderPreview(source).html
    expect(article.querySelectorAll("td img")).toHaveLength(1)
    expect(article.querySelector("td img")?.getAttribute("src")).toBe("light.png")
    expect(article.querySelector("td")?.dataset.cellSize).toBeUndefined()
    expect(article.querySelector("td code")?.textContent).toBe('<img src="code.png">')
  })

  it("sizes preview cells by content even when the units column moves", () => {
    const source = "| 指标 | 单位 | 现在怎么算 |\n|---|---|---|\n| 业务收入 | 万元 | 重点业务合同拆分金额合计 |"
    const article = document.createElement("article")
    article.innerHTML = renderPreview(source).html
    const row = article.querySelectorAll("td")
    expect([...row].map(cell => cell.dataset.cellSize)).toEqual(["label", undefined, "prose"])
    expect(renderMarkdown(source)).not.toContain("data-cell-size")
  })

  it("renders the writing subset and sanitizes raw HTML", () => {
    const html = renderMarkdown(
      "# Hello\n\n**bold** and ~~gone~~\n\n- [x] done\n\n<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n",
    )
    expect(html).toContain('<h1 id="hello">Hello</h1>')
    expect(html).toContain("<strong>bold</strong>")
    expect(html).toContain("<s>gone</s>")
    expect(html).toContain('type="checkbox"')
    expect(html).toContain("checked")
    expect(html).not.toContain("<script>")
    expect(html).not.toContain("onerror")
    expect(html).toContain('<img src="x">')
    expect(html).toContain("<table>")
    expect(html).toContain("<td>1</td>")
  })

  it("renders README-style centered HTML chrome", () => {
    const html = renderMarkdown(`<p align="center">
  <img src="src/assets/brand/vialo-icon.svg" width="96" />
  <a href="#features"><img alt="Platform" src="https://img.shields.io/badge/platform-Windows-0f766e" /></a>
</p>

## Overview
`)
    expect(html).toContain('src="src/assets/brand/vialo-icon.svg"')
    expect(html).toContain('href="#features"')
    expect(html).toContain("text-align: center")
    expect(html).toContain('<h2 id="overview">Overview</h2>')
    expect(html).not.toContain("&lt;p")
    expect(html).not.toContain("&lt;img")
  })

  it("renders GitHub-style alert callouts", () => {
    const html = renderMarkdown("> [!WARNING]\n> Watch the cliff\n")
    expect(html).toContain('class="markdown-alert markdown-alert-warning"')
    expect(html).toContain("markdown-alert-title")
    expect(html).toContain("Warning")
    expect(html).toContain("Watch the cliff")
    expect(html).not.toContain("[!WARNING]")
  })

  it("keeps local image sources for the exporter", () => {
    const html = renderMarkdown("![Plot](assets/plot.png)\n")
    expect(html).toContain('src="assets/plot.png"')
    expect(html).toContain('alt="Plot"')
  })

  it("strips front matter and renders math when enabled", () => {
    const html = renderMarkdown("---\ntitle: Note\n---\n\nEnergy $E=mc^2$ and\n\n$$a^2$$\n")
    expect(stripFrontMatter("---\ntitle: Note\n---\n\n# Body\n").matter).toContain("title: Note")
    expect(html).not.toContain("title")
    expect(html).toContain("katex")
    expect(html).toContain("vp-math")
    expect(html).toContain("vp-math-block")
  })

  it("leaves math and mermaid as source when those flags are off", () => {
    const math = renderMarkdown("$E=mc^2$", { inlineMath: false, blockMath: false })
    expect(math).not.toContain("katex")
    expect(math).toContain("$E=mc^2$")
    const diagram = renderMarkdown("```mermaid\nflowchart LR\nA-->B\n```\n", { mermaidDiagrams: false })
    expect(diagram).toContain("language-mermaid")
    expect(diagram).not.toContain("data-mermaid")
  })

  it("turns mermaid fences into placeholders", () => {
    const html = renderMarkdown("```mermaid\nflowchart LR\nA-->B\n```\n")
    expect(html).toContain('class="vp-mermaid"')
    expect(html).toContain("data-mermaid")
    const encoded = /data-mermaid="([^"]*)"/.exec(html)?.[1] ?? ""
    expect(decodeURIComponent(encoded)).toContain("flowchart LR")
  })
})

describe("buildExportDocument", () => {
  it("exports plain HTML images without admitting HTML event handlers or code examples", async () => {
    const seen: string[] = []
    const doc = await buildExportDocument({
      markdown: '<img alt="A [图]" src="folder/a &amp; b.png" width=72>\n\n`<img src=sample.png>`\n\n<img src=unsafe.png onerror=alert(1)>',
      title: "Images",
      resolveImage: async src => { seen.push(src); return { src: "data:image/png;base64,xxx" } },
    })
    expect(seen).toEqual(["folder/a & b.png", "unsafe.png"])
    expect(doc.html).toContain('<img src="data:image/png;base64,xxx" alt="A [图]" width="72">')
    expect(doc.html).toContain('src="data:image/png;base64,xxx"')
    expect(doc.html).not.toContain("onerror")
    expect(doc.html).toContain("<code>&lt;img src=sample.png&gt;</code>")
  })

  it("allocates different URLs for colliding sources, reuses repeats and targets only src attributes", async () => {
    const doc = await buildExportDocument({
      markdown: "📷 `assets/plot.png` ![A](one/plot.png) ![B](two/plot.png) ![A](one/plot.png) ![C](a&b.png)",
      title: "assets/plot.png",
      resolveImage: async src => ({ src, copy: { fileName: src.split("/").pop()!, source: src } }),
    })
    expect(doc.copies.map(copy => copy.fileName)).toEqual(["plot.png", "plot-2.png", "a&b.png"])
    expect(doc.images.map(edit => doc.html.slice(edit.from, edit.to))).toEqual([
      "assets/plot.png", "assets/plot-2.png", "assets/plot.png", "assets/a%26b.png",
    ])
    for (const edit of doc.images) expect(doc.html.slice(edit.from - 5, edit.from)).toBe('src="')
    expect(doc.images.map(edit => edit.source)).toEqual(["one/plot.png", "two/plot.png", "one/plot.png", "a&b.png"])
  })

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
    expect(document.html).toContain('<h1 id="hello">Hello</h1>')
    expect(document.html).not.toContain("<style>")
  })

  it("includes katex css when the note contains math", async () => {
    const styled = await buildExportDocument({
      markdown: "Energy $E=mc^2$.\n",
      title: "Math",
      resolveImage: async (src) => ({ src }),
    })
    expect(styled.html).toContain("katex")
    expect(styled.html).toContain(".katex")
    const bare = await buildExportDocument({
      markdown: "Energy $E=mc^2$.\n",
      title: "Math",
      bare: true,
      resolveImage: async (src) => ({ src }),
    })
    expect(bare.html).toContain("katex")
    expect(bare.html).not.toContain("<style>")
  })
})
