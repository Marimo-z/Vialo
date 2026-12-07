import { describe, expect, it } from "vitest"
import { extractOutline } from "./outline"

describe("extractOutline", () => {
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
})
