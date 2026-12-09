import { describe, expect, it } from "vitest"
import { aroundCaret, resolveContext } from "./context"

describe("aroundCaret", () => {
  it("returns the full document when under the limit", () => {
    const doc = "hello\nworld"
    expect(aroundCaret(doc, 3, 100)).toEqual({ text: doc, truncated: false })
  })

  it("keeps text near the cursor when truncated", () => {
    const head = "a".repeat(40)
    const mid = "CURSOR"
    const tail = "b".repeat(40)
    const doc = `${head}${mid}${tail}`
    const result = aroundCaret(doc, head.length + 2, 20)
    expect(result.truncated).toBe(true)
    expect(result.text.includes("CUR")).toBe(true)
    expect(result.text.length).toBeLessThanOrEqual(20)
  })
})

describe("resolveContext", () => {
  it("flags missing selection", () => {
    const resolved = resolveContext({
      contextMode: "selection",
      selection: "",
      document: "note",
      cursor: 0,
    })
    expect(resolved.missingSelection).toBe(true)
    expect(resolved.chars).toBe(0)
  })

  it("uses document vicinity for long notes", () => {
    const document = `${"x".repeat(80)}HERE${"y".repeat(80)}`
    const resolved = resolveContext({
      contextMode: "document",
      selection: "",
      document,
      cursor: 82,
      limit: 30,
    })
    expect(resolved.truncated).toBe(true)
    expect(resolved.text.includes("HERE")).toBe(true)
  })
})
