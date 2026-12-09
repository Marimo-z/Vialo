/** @vitest-environment jsdom */
import { EditorState, Text } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { describe, expect, it } from "vitest"
import {
  findTableAt,
  parseTableSource,
  positionForTableCell,
  renderTableCellHtml,
  serializeTable,
  setCellValue,
} from "./tableOps"

describe("table ops", () => {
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
