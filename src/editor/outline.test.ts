import { describe, expect, it } from "vitest"
import { extractOutline, outlineHasChildren, outlineIsVisible, parseOutline, sectionBody } from "./outline"

describe("extractOutline", () => {
  it("indexes real TOCs and visible headings only, preserving normalized editor coordinates", () => {
    const lines = [
      "---", "# YAML", "[TOC]", "---", "[TOC]", "# **安装**", "### 安装-1", "安装", "----",
      "~~~markdown", "[TOC]", "# 围栏", "~~~", "", "    [TOC]", "    # 缩进", "",
      "\\[TOC]", "正文中的 [TOC]", "", "## [`API`](url) &amp; 中文 ###", "## !!!", "## !!!",
    ]
    const doc = lines.join("\r\n")
    const { tocLines, headings } = parseOutline(doc)
    expect(tocLines).toEqual([5])
    expect(headings.map(({ slug, line }) => [slug, line])).toEqual([
      ["安装", 6], ["安装-1", 7], ["安装-2", 8], ["api-中文", 21], ["section", 22], ["section-1", 23],
    ])
    for (const heading of headings) expect(heading.pos).toBe(lines.slice(0, heading.line - 1).join("\n").length + 1)
    expect(extractOutline(doc)[0]).toEqual({ level: 1, line: 6, pos: headings[0].pos, text: "安装" })
  })

  it("reads ATX and Setext headings with document offsets", () => {
    const markdown = "# Alpha\n\n## Beta\n\nHello\n\nSetext title\n=======\n"
    const headings = extractOutline(markdown)
    expect(headings.map((heading) => [heading.level, heading.text, heading.line])).toEqual([
      [1, "Alpha", 1],
      [2, "Beta", 3],
      [1, "Setext title", 7],
    ])
    expect(markdown.slice(headings[0].pos, headings[0].pos + 7)).toBe("# Alpha")
    expect(markdown.slice(headings[2].pos, headings[2].pos + 12)).toBe("Setext title")
  })

  it("skips YAML front matter so the closing rule is not a heading", () => {
    const markdown = "---\ntitle: Hidden\n---\n\n# Visible\n"
    expect(extractOutline(markdown).map((heading) => heading.text)).toEqual(["Visible"])
  })

  it("ignores headings inside fences and a thematic break", () => {
    const markdown = "```md\n# Hidden\n```\n\n---\n\n# Shown\n"
    expect(extractOutline(markdown).map((heading) => heading.text)).toEqual(["Shown"])
  })

  it("supports outline folding visibility", () => {
    const headings = extractOutline("# A\n\n## B\n\n### C\n\n## D\n\n# E\n")
    expect(outlineHasChildren(headings, 0)).toBe(true)
    expect(outlineHasChildren(headings, 4)).toBe(false)
    const collapsed = new Set([headings[0].pos])
    expect(outlineIsVisible(headings, 0, collapsed)).toBe(true)
    expect(outlineIsVisible(headings, 1, collapsed)).toBe(false)
    expect(outlineIsVisible(headings, 2, collapsed)).toBe(false)
    expect(outlineIsVisible(headings, 3, collapsed)).toBe(false)
    expect(outlineIsVisible(headings, 4, collapsed)).toBe(true)
  })
})

it("bounds chapter bodies by real top-level headings and preserves Markdown spaces", () => {
  const markdown = [
    "---", "title: Sample", "---", "# Start", "", "    indented code", "",
    "```md", "# fake", "```", "", "Text  ", "", "### Skipped levels", "",
    "Next", "", "Setext", "======", "", "> # Quoted", "", "Tail", "",
  ].join("\n")
  const { sections } = parseOutline(markdown)
  expect([...sections.keys()]).toEqual(["start", "skipped-levels", "setext"])
  const read = (slug: string) => {
    const body = sectionBody(markdown, sections.get(slug)!)
    return body && markdown.slice(body.from, body.to)
  }
  expect(read("start")).toBe("    indented code\n\n```md\n# fake\n```\n\nText  ")
  expect(read("skipped-levels")).toBe("Next")
  expect(read("setext")).toBe("> # Quoted\n\nTail")
})
