import { describe, expect, it } from "vitest"
import { resolveCodeLanguage } from "./codeHighlight"

describe("code language resolution", () => {
  it("maps fence labels onto the right language", () => {
    expect(resolveCodeLanguage("js")?.name).toBe("JavaScript")
    expect(resolveCodeLanguage("javascript")?.name).toBe("JavaScript")
    expect(resolveCodeLanguage("java")?.name).toBe("Java")
    expect(resolveCodeLanguage("py")?.name).toBe("Python")
    expect(resolveCodeLanguage("rs")?.name).toBe("Rust")
    expect(resolveCodeLanguage("c++")?.name).toBe("C++")
    expect(resolveCodeLanguage("tsx")?.name).toBe("TSX")
    expect(resolveCodeLanguage("docker")?.name).toBe("Dockerfile")
    expect(resolveCodeLanguage("ps1")?.name).toBe("PowerShell")
    expect(resolveCodeLanguage("yml")?.name).toBe("YAML")
    expect(resolveCodeLanguage("html")?.name).toBe("HTML")
  })

  it("leaves plain and unknown fences unhighlighted", () => {
    expect(resolveCodeLanguage("plaintext")).toBeNull()
    expect(resolveCodeLanguage("text")).toBeNull()
    expect(resolveCodeLanguage("mermaid")).toBeNull()
    expect(resolveCodeLanguage("not-a-language")).toBeNull()
  })
})
