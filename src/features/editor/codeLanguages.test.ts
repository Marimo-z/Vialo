import { describe, expect, it } from "vitest"
import { filterCodeLanguages } from "./codeLanguages"

describe("filterCodeLanguages", () => {
  it("filters by prefix and substring", () => {
    expect(filterCodeLanguages("j")).toEqual(
      expect.arrayContaining(["jade", "java", "javascript", "jinja2", "js", "json", "jsx"]),
    )
    expect(filterCodeLanguages("python")[0]).toBe("python")
  })
})
