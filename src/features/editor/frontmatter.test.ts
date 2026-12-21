import { describe, expect, it } from "vitest"
import { readFrontMatter, splitTags, writeFrontMatter } from "./frontmatter"

describe("front matter", () => {
  it("reads title, tags, and date", () => {
    const doc = readFrontMatter('---\ntitle: "Hello"\ntags: [a, b]\ndate: 2026-01-02\nauthor: ada\n---\n\n# Body\n')
    expect(doc?.title).toBe("Hello")
    expect(doc?.tags).toBe("a, b")
    expect(doc?.date).toBe("2026-01-02")
    expect(doc?.tagsBracket).toBe(true)
    expect(doc?.body).toBe("\n# Body\n")
  })

  it("rewrites known keys and keeps the rest", () => {
    const source = "---\ntitle: Old\nauthor: ada\n---\n\n# Body\n"
    const next = writeFrontMatter(source, { title: "New", tags: "a, b", date: "2026-05-01" })
    expect(next).toBe("---\ntitle: New\nauthor: ada\ntags: a, b\ndate: 2026-05-01\n---\n\n# Body\n")
    expect(readFrontMatter(next)?.title).toBe("New")
  })

  it("keeps bracket tags when that was the original style", () => {
    const source = "---\ntags: [a, b]\n---\n"
    const next = writeFrontMatter(source, { title: "", tags: "a, c", date: "" })
    expect(next).toContain("tags: [a, c]")
  })

  it("splits pasted tags, ignores empty entries and keeps the first occurrence", () => {
    expect(splitTags("one，two, one, ,three")).toEqual(["one", "two", "three"])
  })

  it("preserves quoted dates and custom fields when editing tags", () => {
    const source = "---\ndate: '2026-11-12'\nauthor: Ada\ntags: [a]\n---\nbody"
    expect(writeFrontMatter(source, { title: "", tags: "b, c", date: "2026-11-12" }))
      .toBe(source.replace("[a]", "[b, c]"))
  })

  it("returns null when the document has no front matter", () => {
    expect(readFrontMatter("# Hello\n")).toBeNull()
    expect(writeFrontMatter("# Hello\n", { title: "X", tags: "", date: "" })).toBe("# Hello\n")
  })
})