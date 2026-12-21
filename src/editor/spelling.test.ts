import { expect, it } from "vitest"
import { EditorState } from "@codemirror/state"
import { markdown } from "@codemirror/lang-markdown"
import { prose } from "./spelling"

it("masks code, URLs and email without shifting UTF-16 offsets", () => {
  const doc = "😀 speling `codde` [visible](https://example.org) www.test.net a@example.org\n```js\nlet wrongg\n```\n\n    indentted\n\nend"
  const state = EditorState.create({ doc, extensions: [markdown()] })
  const result = prose(state, 0, doc.length)
  expect(result.length).toBe(doc.length)
  expect(result.indexOf("speling")).toBe(3)
  expect(result.indexOf("end")).toBe(doc.indexOf("end"))
  expect(result).toContain("visible")
  expect(result).not.toMatch(/codde|example|test.net|wrongg|indentted/)
})
