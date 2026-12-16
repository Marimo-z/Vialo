import { describe, expect, it } from "vitest"
import { countText } from "./words"

describe("countText", () => {
  it("counts the visible link label and skips numbering and task flags", () => {
    expect(countText("1. [文稿](https://vialo.test/a)\n- [x] done")).toEqual({ words: 3, chars: 6 })
  })
  it("counts CJK characters and latin words, skipping front matter and code", () => {
    const text = "---\ntitle: Demo\n---\n\n你好 world\n\n```js\nconst skip = 1\n```\n"
    expect(countText(text)).toEqual({ words: 3, chars: 7 })
  })
})
