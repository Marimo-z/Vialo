/** @vitest-environment jsdom */
import { expect, it } from "vitest"
import { resolveNoteUrl } from "../../shared/lib/paths"
import { imageReference, linkForClipboard } from "./imageDrag"

it("inserts portable relative links and escapes Markdown delimiters", () => {
  const link = imageReference("C:\\notes\\a.md", "C:\\notes\\assets\\图 [1](2).png", true)
  expect(link).toBe("![图 \\[1\\](2)](./assets/%E5%9B%BE%20%5B1%5D%282%29.png)")
  expect(imageReference("/Users/dev/a/x.md", "/Users/dev/b/img.webp", true)).toBe("![img](../b/img.webp)")
})

it("round trips reserved filename characters and other Windows volumes", () => {
  for (const path of ["C:\\notes\\a#b%20.svg", "D:\\assets\\a b.jpeg"]) {
    const link = imageReference("C:\\notes\\a.md", path, false)
    expect(resolveNoteUrl("C:\\notes", link.slice(link.indexOf("](") + 2, -1))).toBe(path)
  }
})

it("uses the active Markdown document as the base for clipboard links", () => {
  expect(linkForClipboard("/notes/docs/a.md","/notes/b.md",false)).toBe("[b](../b.md)")
  expect(linkForClipboard("/notes/a.md","/notes/pic.png",true)).toBe("![pic](./pic.png)")
  expect(linkForClipboard("/notes/a.txt","/notes/b.md",false)).toBeNull()
  expect(linkForClipboard("C:/a.md","D:/b.md",false)).toBeNull()
})
