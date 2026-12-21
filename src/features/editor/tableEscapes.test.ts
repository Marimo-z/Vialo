import { Text } from "@codemirror/state"
import { expect, it } from "vitest"
import { findTableAt, parseTableSource, positionForTableCell, serializeTable } from "./tableOps"

it.each(["| A | B |\n| --- | --- |\n| x\\|y | 乙 |", "A | B\n--- | ---\nx\\|y | 乙"])("preserves escaped delimiters and maps the caret in %s", source => {
  const doc = Text.of(source.split("\n"))
  const table = findTableAt(doc, source.indexOf("乙"))!
  expect(table.col).toBe(1)
  expect(positionForTableCell(doc, 0, 1, 1)).toBe(source.indexOf("乙"))
  expect(parseTableSource(serializeTable(table.header, table.aligns, table.rows))?.rows).toEqual([["x\\|y", "乙"]])
})
