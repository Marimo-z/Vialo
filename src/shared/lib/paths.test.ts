import { describe, expect, it } from "vitest"
import { workspacePath, formatImageSrc, joinUnder, normalizeLocalPath, pathStartsWith, resolveNoteUrl, samePath } from "./paths"

describe("paths", () => {
  it("copies only paths inside the current workspace with portable separators", () => {
    expect(workspacePath("C:\\Notes\\", "c:/Notes/图 1\\a.png")).toBe("图 1/a.png")
    expect(workspacePath("/Users/a/docs", "/Users/a/docs/sub/test.txt")).toBe("sub/test.txt")
    expect(workspacePath("/Users/a/docs", "/Users/a/docs2/private.txt")).toBeNull()
    expect(workspacePath(null, "/tmp/a")).toBeNull()
  })
  it("formats image markdown sources from preferences", () => {
    expect(formatImageSrc("assets/a.png", "C:\\notes\\post.md", { preferRelative: true, dotSlash: false })).toBe("assets/a.png")
    expect(formatImageSrc("assets/a.png", "C:\\notes\\post.md", { preferRelative: true, dotSlash: true })).toBe("./assets/a.png")
    expect(formatImageSrc("assets/a.png", "C:\\notes\\post.md", { preferRelative: false, dotSlash: true })).toBe("C:/notes/assets/a.png")
  })

  it("joins a relative asset under the note directory", () => {
    expect(joinUnder("C:\\notes\\sub", "assets/a.png")).toBe("C:\\notes\\sub\\assets\\a.png")
  })

  it("normalizes parent segments without dropping the drive", () => {
    expect(joinUnder("C:\\notes\\sub", "../b.png")).toBe("C:\\notes\\b.png")
    expect(joinUnder("C:\\notes", "..\\..\\Windows\\a.png")).toBeNull()
  })

  it("leaves remote urls unresolved and accepts absolute local urls", () => {
    expect(resolveNoteUrl("C:\\notes", "https://example.com/a.png")).toBeNull()
    expect(resolveNoteUrl("C:\\notes", "assets/a.png")).toBe("C:\\notes\\assets\\a.png")
    expect(resolveNoteUrl("C:\\notes", "C:\\notes\\assets\\a.png")).toBe("C:\\notes\\assets\\a.png")
    expect(resolveNoteUrl("C:\\notes", "C:/notes/assets/a.png")).toBe("C:\\notes\\assets\\a.png")
    expect(resolveNoteUrl("C:\\notes", "<C:/notes/assets/a.png>")).toBe("C:\\notes\\assets\\a.png")
  })

  it("normalizes file urls and windows separators for local images", () => {
    expect(normalizeLocalPath("C:/Work/logo.png")).toBe("C:\\Work\\logo.png")
    expect(normalizeLocalPath("file:///C:/Work/logo.png")).toBe("C:\\Work\\logo.png")
  })

  it("compares windows paths and prefixes without caring about slash or case", () => {
    expect(samePath("C:/Notes/A.md", "c:\\notes\\a.md")).toBe(true)
    expect(pathStartsWith("C:/Notes/sub/a.md", "c:\\notes")).toBe(true)
    expect(pathStartsWith("C:/Notes-other/a.md", "C:\\Notes")).toBe(false)
  })
})
