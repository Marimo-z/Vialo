import { EditorState } from "@codemirror/state"
import { describe, expect, it } from "vitest"
import { findFences } from "./format"

describe("fence detection", () => {
  it("finds fenced blocks by line scan", () => {
    const fences = findFences(
      EditorState.create({
        doc: "intro\n\n```bash\nnpm i\n```\n\n```js\nconst a = 1\n```\n",
      }).doc,
    )
    expect(fences).toHaveLength(2)
    expect(fences[0].info).toBe("bash")
    expect(fences[1].info).toBe("js")
  })

  it("returns the fence covering a body position", () => {
    const doc = EditorState.create({
      doc: "```python\nprint(1)\n```\n\ntext\n",
    }).doc
    const fences = findFences(doc)
    const inside = doc.line(2).from
    const outside = doc.line(5).from
    expect(fences.find((fence) => inside >= fence.from && inside <= fence.to)?.info).toBe("python")
    expect(fences.find((fence) => outside >= fence.from && outside <= fence.to)).toBeUndefined()
  })

  it("finds fences indented inside list items", () => {
    const doc = EditorState.create({
      doc: [
        "1. setup",
        "",
        "   ```bash",
        "   echo hi",
        "   ```",
        "",
        "2. next",
        "",
        "   ```xml",
        "   <?xml version=\"1.0\"?>",
        "   <project/>",
        "   ```",
        "",
      ].join("\n"),
    }).doc
    const fences = findFences(doc)
    expect(fences).toHaveLength(2)
    expect(fences[0].info).toBe("bash")
    expect(fences[1].info).toBe("xml")
    expect(doc.sliceString(fences[1].from, fences[1].to)).toContain("<?xml")
  })
})
