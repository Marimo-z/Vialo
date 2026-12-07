import { describe, expect, it } from "vitest"
import { joinUnder, pathStartsWith, resolveNoteUrl, samePath } from "./paths"

describe("paths", () => {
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
  })

  it("compares windows paths and prefixes without caring about slash or case", () => {
    expect(samePath("C:/Notes/A.md", "c:\\notes\\a.md")).toBe(true)
    expect(pathStartsWith("C:/Notes/sub/a.md", "c:\\notes")).toBe(true)
    expect(pathStartsWith("C:/Notes-other/a.md", "C:\\Notes")).toBe(false)
  })
})
