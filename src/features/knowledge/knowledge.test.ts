import { expect, it } from "vitest"
import { markdownLink, updatedLinks, references } from "./knowledge"

it("keeps link labels, fragments, examples and unrelated paths intact",()=>{
  const source="C:/notes/sub/n.md", old="C:/notes/a.md", next="C:/notes/a b.md"
  const examples="\n"+String.fromCharCode(96)+"[x](../a.md)"+String.fromCharCode(96)+"\n~~~\n[x](../a.md)\n~~~\n[other](a.md)"
  const text="[title](../a.md#part)"+examples
  expect(updatedLinks(text,source,old,next)).toBe("[title](../a%20b.md#part)"+examples)
  expect(updatedLinks(text,source,next,old)).toBe(text)
})
it("round trips spaces, non-ASCII and parentheses",()=>{
  const source="/notes/foo/n.md", target="/notes/bar/指南 (1).md"
  expect(references(markdownLink(source,target),source)[0].target).toBe(target)
})

it("moves incoming links and outgoing image references without changing fragments or examples", () => {
  const old = "C:\\notes\\文档.md", next = "C:\\notes\\docs\\文档.md"
  const content = "![pic](./assets/a%20b.png?v=2#x) [web](https://example.org) [ref](#one)"
  expect(updatedLinks(content, old, old, next)).toBe("![pic](../assets/a%20b.png?v=2#x) [web](https://example.org) [ref](#one)")
  expect(updatedLinks("[ref](文档.md#one)", "C:\\notes\\index.md", old, next))
    .toBe("[ref](docs/%E6%96%87%E6%A1%A3.md#one)")
})

it("preserves links inside a moved folder and rewrites only those crossing its boundary", () => {
  const old = "/notes/docs", next = "/notes/archive/docs"
  expect(updatedLinks("![](./pic.png) [x](../a.md)", old+"/b.md", old, next))
    .toBe("![](./pic.png) [x](../../a.md)")
  expect(updatedLinks("[img]: docs/a.png\n\n![][img]", "/notes/a.md", old, next))
    .toBe("[img]: archive/docs/a.png\n\n![][img]")
})
