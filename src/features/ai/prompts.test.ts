import { describe, expect, it } from "vitest"
import { buildUserContent, DEFAULT_PROMPTS, systemPromptFor, truncateContext } from "./prompts"

describe("ai prompts", () => {
  it("builds polish and write system prompts", () => {
    expect(systemPromptFor("polish", "concise")).toMatch(/concise/i)
    expect(systemPromptFor("write")).toMatch(/Markdown/)
    expect(systemPromptFor("chat")).toMatch(/assistant/i)
  })

  it("prefers prompt overrides when provided", () => {
    expect(systemPromptFor("chat", undefined, { chat: "Custom chat prompt" })).toBe("Custom chat prompt")
    expect(systemPromptFor("polish", "fix", { fix: "Only fix typos." })).toBe("Only fix typos.")
    expect(systemPromptFor("write", undefined, {})).toBe(DEFAULT_PROMPTS.write)
  })

  it("includes selection context in the user payload", () => {
    const content = buildUserContent({
      prompt: "Make this clearer",
      contextMode: "selection",
      selection: "hello world",
      document: "full doc",
      truncated: false,
    })
    expect(content).toContain("Selected text:")
    expect(content).toContain("hello world")
    expect(content).toContain("Make this clearer")
  })

  it("truncates long document context", () => {
    const long = "x".repeat(100)
    const result = truncateContext(long, 40)
    expect(result.truncated).toBe(true)
    expect(result.text).toHaveLength(40)
  })
})
