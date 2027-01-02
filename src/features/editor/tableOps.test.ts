/** @vitest-environment jsdom */
import { EditorState, Text } from "@codemirror/state"
import { ensureSyntaxTree } from "@codemirror/language"
import { markdown } from "@codemirror/lang-markdown"
import { GFM } from "@lezer/markdown"
import { EditorView } from "@codemirror/view"
import { describe, expect, it } from "vitest"
import {
  canTableAction,
  deleteRow,
  findTableAt,
  parseTableSource,
  positionForTableCell,
  renderTableCellHtml,
  serializeTable,
  setCellValue,
} from "./tableOps"

describe("table ops", () => {
  it("uses the completed parse for tables beyond the initial viewport", () => {
    const before = "正文段落\n\n".repeat(800)
    const doc = before + "| A | B |\n| --- | --- |\n| a | b |"
    const state = EditorState.create({ doc, extensions: markdown({ extensions: GFM }) })
    ensureSyntaxTree(state, doc.length, 500)
    expect(findTableAt(state, before.length)?.rows).toEqual([["a", "b"]])
  })

  it("finds a pipe table around the caret", () => {
    const doc = Text.of(["before", "| A | B |", "| --- | --- |", "| 1 | 2 |", "after"])
    const inside = doc.line(4).from + 2
    const table = findTableAt(doc, inside)
    expect(table).toBeTruthy()
    expect(table?.header).toEqual(["A", "B"])
    expect(table?.rows).toEqual([["1", "2"]])
    expect(table?.row).toBe(1)
  })

  it("serializes aligned columns", () => {
    const text = serializeTable(["Name", "Age"], ["left", "right"], [["Ada", "36"]])
    expect(text).toContain("| Name | Age |")
    expect(text).toContain("| :--- |")
    expect(text).toContain("| ---: |")
    expect(text).toContain("| Ada")
  })

  it("keeps short first-column alignment markers valid", () => {
    const text = serializeTable(["A", "B"], ["center", "left"], [["1", "2"]])
    expect(text.split("\n")[1]).toMatch(/^\| :---: \| :--- \|$/)
    expect(parseTableSource(text)?.aligns).toEqual(["center", "left"])
  })

  it("parses alignment markers from table source", () => {
    const parsed = parseTableSource("| Left | Mid | Right |\n| :--- | :---: | ---: |\n| a | b | c |")
    expect(parsed?.aligns).toEqual(["left", "center", "right"])
    expect(parsed?.header).toEqual(["Left", "Mid", "Right"])
    expect(parsed?.rows).toEqual([["a", "b", "c"]])
  })

  it("updates one cell and keeps the table parseable", () => {
    const parent = document.createElement("div")
    document.body.append(parent)
    const view = new EditorView({
      parent,
      state: EditorState.create({ doc: "| A | B |\n| --- | --- |\n| 1 | 2 |" }),
    })
    setCellValue(view, 0, 1, 0, "one")
    const text = view.state.doc.toString()
    expect(text).toContain("| one |")
    expect(parseTableSource(text)?.rows).toEqual([["one", "2"]])
    view.destroy()
    parent.remove()
  })

  it("renders inline markdown inside table cells", () => {
    expect(renderTableCellHtml('`<img src="demo.png">`')).toContain("<code>&lt;img")
    expect(renderTableCellHtml('<img src="javascript:alert(1)">')).not.toContain("<img")
    expect(renderTableCellHtml('<img src="ok.png" onload="bad()">')).toBe('<img src="ok.png" alt="">')
    expect(renderTableCellHtml("**加粗** 和 *斜体* 与 `code`")).toBe(
      "<strong>加粗</strong> 和 <em>斜体</em> 与 <code>code</code>",
    )
    expect(renderTableCellHtml("[链接](#a)")).toContain("<a href=\"#a\">链接</a>")
  })

  it("maps a visual cell back to source caret position", () => {
    const doc = Text.of(["| A | B |", "| :---: | ---: |", "| 1 | 2 |"])
    const pos = positionForTableCell(doc, 0, 1, 1)
    const table = findTableAt(doc, pos)
    expect(table?.row).toBe(1)
    expect(table?.col).toBe(1)
    expect(table?.aligns[1]).toBe("right")
  })
})

it("protects the header and disables moves outside the table", () => {
  const doc = Text.of(["| A | B |", "| --- | --- |", "| 1 | 2 |", "| 3 | 4 |"])
  const header = findTableAt(doc, 2)!
  expect(deleteRow({} as EditorView, header)).toBe(false)
  for (const action of ["delRow", "rowUp", "rowDown", "colLeftMove"]) {
    expect(canTableAction(header, action)).toBe(false)
  }
  expect(canTableAction({ ...header, header: ["A"] }, "delCol")).toBe(false)
  const first = { ...header, row: 1 }
  expect(canTableAction(first, "rowUp")).toBe(false)
  expect(canTableAction(first, "rowDown")).toBe(true)
  expect(canTableAction(first, "delRow")).toBe(true)
  const last = { ...header, row: 2, col: 1 }
  expect(canTableAction(last, "rowDown")).toBe(false)
  expect(canTableAction(last, "colRightMove")).toBe(false)
})
