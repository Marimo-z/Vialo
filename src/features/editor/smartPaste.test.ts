import { describe, expect, it } from "vitest"
import { EditorState } from "@codemirror/state"
import { formatSmartPaste, isUrl, smartPasteForSelection } from "./smartPaste"

describe("smartPaste", () => {
  it("detects urls", () => {
    expect(isUrl("https://vialo.app")).toBe(true)
    expect(isUrl("www.example.com")).toBe(true)
    expect(isUrl("not a url")).toBe(false)
  })

  it("wraps urls as links", () => {
    expect(formatSmartPaste("https://a.com", "")).toBe("<https://a.com>")
    expect(formatSmartPaste("https://a.com", "Vialo")).toBe("[Vialo](https://a.com)")
    expect(formatSmartPaste("www.a.com", "Site")).toBe("[Site](https://www.a.com)")
  })

  it("turns plain multiline text into a bullet list", () => {
    expect(formatSmartPaste("alpha\nbeta\n", "")).toBe("- alpha\n- beta")
  })

  it("leaves markdown-looking lists alone", () => {
    expect(formatSmartPaste("- a\n- b\n", "")).toBeNull()
    expect(formatSmartPaste("# Title\nbody\n", "")).toBeNull()
  })

  it("lists short checklist-like lines", () => {
    expect(formatSmartPaste("买牛奶\n回邮件\n", "")).toBe("- 买牛奶\n- 回邮件")
    expect(formatSmartPaste("[ ] milk\n[x] mail\n", "")).toBe("- [ ] milk\n- [x] mail")
  })

  it("leaves long or sentence-like lines unchanged", () => {
    expect(formatSmartPaste(`alpha\n${"x".repeat(41)}\n`, "")).toBeNull()
    expect(formatSmartPaste("今天天气很好，我们去公园散步。\n然后再去超市买一点水果。\n", "")).toBeNull()
    expect(formatSmartPaste("See you tomorrow.\nThanks for coming.\n", "")).toBeNull()
  })
})

it.each(["alpha\n\nbeta", "  a\n  b", "~~~ts\nx\n~~~", "![alt](a.png)\ntext", "Title\n==="])(
  "preserves structured text %s", (source) => expect(formatSmartPaste(source, "")).toBeNull(),
)

it.each([["3. 计划", "   "], ["> - 审核", ">   "], ["- [ ] 任务", "  "]])("keeps spreadsheet rows under %s", (doc, prefix) => {
  const state = EditorState.create({ doc, selection: { anchor: doc.length } })
  const result = smartPasteForSelection(state, "名称\t数量\r\n甲|乙\t2")
  const rows = result!.trimEnd().split("\n").slice(-3)
  expect(rows.every(row => row.startsWith(prefix + "|"))).toBe(true)
  expect(rows[2]).toContain("甲\\|乙")
})

it.each([
  ["   - ", "甲\n   - 乙"],
  ["> 9) ", "甲\n> 10) 乙"],
  ["  * [x] ", "甲\n  * [ ] 乙"],
])("continues an empty list marker %s for short pasted items", (doc, expected) => {
  const state = EditorState.create({ doc, selection: { anchor: doc.length } })
  expect(smartPasteForSelection(state, "甲\n乙")).toBe(expected)
  expect(smartPasteForSelection(state, "甲。\n乙。")).toBeNull()
})

it("preserves Markdown cells and quote depth when pasting a pipe table", () => {
  const doc = "> > "
  const state = EditorState.create({ doc, selection: { anchor: doc.length } })
  expect(smartPasteForSelection(state, "| A |\n| --- |\n| **B** |")).toBe("| A |\n> > | --- |\n> > | **B** |\n")
})
