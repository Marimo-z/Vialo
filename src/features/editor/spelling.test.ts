/** @vitest-environment jsdom */
import { expect, it } from "vitest"
import { EditorState } from "@codemirror/state"
import { markdown } from "@codemirror/lang-markdown"
import { EditorView } from "@codemirror/view"
import { englishDictionaries, ignoreSpelling, prose, removePersonalWord, selectedDictionary, spellingExceptions, useDictionary } from "./spelling"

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

it("checks only English words in mixed Markdown without moving offsets", () => {
  const doc = "中文😀这是speling测试，日本語한글 Vialo Markdown macOS Linux GitHub API camelCase snake_case v2beta\n\n" +
    "C:\\docs\\mistakke.png docs/screenshots/logo-theme.png https://example.org/typo $wrongg$ $$mathh$$\n\n" +
    "<div>skippme</div>\n\n[visible](folder/wroong) **writting** can't"
  const state = EditorState.create({ doc, extensions: [markdown()] })
  const result = prose(state, 0, doc.length)
  expect(result.length).toBe(doc.length)
  expect(result.trim().split(/\s+/)).toEqual(["speling", "visible", "writting", "can't"])
  expect(result.indexOf("writting")).toBe(doc.indexOf("writting"))
  expect(result.indexOf("speling")).toBe(doc.indexOf("speling"))
})

it("filters installed dictionaries, ignores a saved non-English selection and respects explicit English", () => {
  const languages = englishDictionaries(["zh-CN", "en-US", "ja", "en_GB", "en-US"])
  expect(languages).toEqual(["en-US", "en_GB"])
  useDictionary.setState({ languages, language: "zh-CN" })
  expect(selectedDictionary()).toBe("en-US")
  useDictionary.setState({ language: "en_GB" })
  expect(selectedDictionary()).toBe("en_GB")
  useDictionary.setState({ languages: [], language: "" })
  expect(selectedDictionary()).toBeUndefined()
})

it("tracks ignored occurrences across edits, keeps document ignores local and personal words removable", () => {
  const doc = "speling Speling"
  const view = new EditorView({ doc, extensions: [spellingExceptions] })
  const other = EditorState.create({ doc, extensions: [spellingExceptions] })
  const words = (state: EditorState) => prose(state, 0, state.doc.length).trim()
  const issue = (from: number) => ({ doc: view.state.doc, from, to: from + 7, suggestions: [] })
  try {
    ignoreSpelling(view, issue(0), "once")
    expect(words(view.state)).toBe("Speling")
    view.dispatch({ changes: { from: 0, insert: "你好" } })
    expect(words(view.state)).toBe("Speling")
    ignoreSpelling(view, issue(10), "document")
    expect(words(view.state)).toBe("")
    expect(words(other)).toBe(doc)
    ignoreSpelling(view, issue(10), "personal")
    expect(words(other)).toBe("")
    expect(localStorage.getItem("vialo.spelling.personal")).toContain("speling")
    removePersonalWord("speling", view)
    expect(words(other)).toBe(doc)
    expect(words(view.state)).toBe("")
  } finally {
    view.destroy()
    useDictionary.setState({ personal: [] })
    localStorage.removeItem("vialo.spelling.personal")
  }
})
