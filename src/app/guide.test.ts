import { expect, it } from "vitest"
import { guideContent } from "./guide"
import type { Lang } from "../shared/i18n"

it.each(["zh", "zh-TW", "en", "ja", "ko"] as Lang[])("provides complete lessons in %s", lang => {
  const { text, copies, practice } = guideContent("Guide", lang)
  expect(text).not.toContain("undefined")
  expect(text.match(/^## \d+\./gm)).toHaveLength(12)
  expect(copies).toHaveLength(11)
  for (const example of copies) {
    expect(text.slice(example.pos)).toMatch(/^\n\n~~~~markdown\n/)
    expect(example.code.length).toBeGreaterThan(0)
  }
  expect(practice).toContain("- [x]")
  expect(practice).not.toContain("./images/train.jpg")
})
