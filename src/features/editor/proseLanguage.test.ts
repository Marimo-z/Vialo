/** @vitest-environment jsdom */
import { it, expect } from "vitest"
import { EditorState } from "@codemirror/state"
import { language } from "@codemirror/language"
import { unformattedProse } from "./incrementalProse"
import { proseLanguage } from "./setup"

it("restores the Markdown grammar on the first structural edit without losing text", () => {
  const doc = "写作内容\n".repeat(21000)
  const initial = EditorState.create({doc,extensions:proseLanguage(doc)})
  expect(initial.facet(language)).toBeNull()
  const plain = initial.update({changes:{from:0,insert:"段落"}}).state
  expect(plain.facet(language)).toBeNull()
  expect(plain.facet(unformattedProse)).toBe(true)
  const rich = plain.update({changes:{from:0,insert:"# "}}).state
  expect(rich.facet(language)).toBeTruthy()
  expect(rich.facet(unformattedProse)).toBe(false)
  expect(rich.doc.toString()).toBe("# 段落"+doc)
})
