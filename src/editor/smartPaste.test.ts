import { describe, expect, it } from "vitest"
import { formatSmartPaste, isUrl } from "./smartPaste"

describe("smartPaste", () => {
  it("detects urls", () => {
    expect(isUrl("https://vialo.app")).toBe(true)
    expect(isUrl("www.example.com")).toBe(true)
    expect(isUrl("not a url")).toBe(false)
  })

  it("wraps urls as links", () => {
    expect(formatSmartPaste("https://a.com", "")).toBe("<https://a.com>")
    expect(formatSmartPaste("https://a.com", "Vialo")).toBe("[Vialo](https://a.com)")
    expect(formatSmartPaste("www.a.com", "Site")).toBe("[Site](https://www.a.com)")
  })

  it("turns plain multiline text into a bullet list", () => {
    expect(formatSmartPaste("alpha\nbeta\n", "")).toBe("- alpha\n- beta")
  })

  it("leaves markdown-looking lists alone", () => {
    expect(formatSmartPaste("- a\n- b\n", "")).toBeNull()
    expect(formatSmartPaste("# Title\nbody\n", "")).toBeNull()
  })
})
