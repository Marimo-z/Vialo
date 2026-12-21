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
