import { Text } from "@codemirror/state"
import { expect, it } from "vitest"
import { renderTableCellHtml, findTableAt, parseTableSource, positionForTableCell, serializeTable } from "./tableOps"

it.each(["| A | B |\n| --- | --- |\n| x\\|y | 乙 |", "A | B\n--- | ---\nx\\|y | 乙"])("preserves escaped delimiters and maps the caret in %s", source => {
  const doc = Text.of(source.split("\n"))
  const table = findTableAt(doc, source.indexOf("乙"))!
  expect(table.col).toBe(1)
  expect(positionForTableCell(doc, 0, 1, 1)).toBe(source.indexOf("乙"))
  expect(parseTableSource(serializeTable(table.header, table.aligns, table.rows))?.rows).toEqual([["x\\|y", "乙"]])
})

it("renders only explicit breaks as HTML in table cells", () => {
  expect(renderTableCellHtml("甲<br>乙")).toContain("<br>")
  expect(renderTableCellHtml("`<br>`")).toContain("&lt;br&gt;")
  expect(renderTableCellHtml("<script>")).not.toContain("<script>")
})
