import { describe, expect, it } from "vitest"
import { countText } from "./words"

describe("countText", () => {
  it("counts CJK characters and latin words, skipping front matter and code", () => {
    const text = "---\ntitle: Demo\n---\n\n你好 world\n\n```js\nconst skip = 1\n```\n"
    expect(countText(text)).toEqual({ words: 3, chars: 7 })
  })
})
