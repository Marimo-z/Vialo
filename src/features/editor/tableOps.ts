import { isolateHistory } from "@codemirror/commands"
import { StateEffect, StateField, type Text } from "@codemirror/state"
import type { EditorView } from "@codemirror/view"
import MarkdownIt from "markdown-it"

const cellMarkdown = new MarkdownIt({ html: false, linkify: true, breaks: false })

// Only allow explicit breaks. Markdown code spans and escaped tags stay literal.
cellMarkdown.inline.ruler.before("html_inline", "cell_break", (state, silent) => {
  if (state.src[state.pos] !== "<") return false
  const tag = /^<br\s*\/?>/i.exec(state.src.slice(state.pos))
  if (!tag) return false
  if (!silent) state.push("hardbreak", "br", 0)
  state.pos += tag[0].length
  return true
})

/** Render one table cell's Markdown (bold/italic/code/links) for live preview. */
export function renderTableCellHtml(source: string): string {
  return cellMarkdown.renderInline(source)
}

export type TableEdit = { from: number; row: number; col: number }

export const tableEditEffect = StateEffect.define<TableEdit | null>()

export const tableEditField = StateField.define<TableEdit | null>({
  create: () => null,
  update(value, transaction) {
    for (const effect of transaction.effects) {
      if (effect.is(tableEditEffect)) return effect.value
    }
    if (!value) return null
    if (transaction.docChanged) {
      return {
        from: transaction.changes.mapPos(value.from, 1),
        row: value.row,
        col: value.col,
      }
    }
    if (transaction.selection) {
      const head = transaction.state.selection.main.head
      const table = findTableAt(transaction.state.doc, head)
      if (!table || head < table.from || head > table.to) return null
    }
    return value
  },
})

export type ColAlign = "left" | "center" | "right" | "none"

export type MdTable = {
  from: number
  to: number
  header: string[]
  aligns: ColAlign[]
  rows: string[][]
  row: number
  col: number
}

function isSepLine(text: string): boolean {
  return /^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(text.trim())
}

function isPipeLine(text: string): boolean {
  const trimmed = text.trim()
  return trimmed.includes("|") && !trimmed.startsWith("```")
}

// GFM treats a pipe after an odd run of backslashes as cell content.
function pipes(line: string) {
  const result: number[] = []
  let escapes = 0
  for (let i = 0; i < line.length; i++) {
    if (line[i] === "|" && escapes % 2 === 0) result.push(i)
    escapes = line[i] === "\\" ? escapes + 1 : 0
  }
  return result
}

function splitRow(line: string): string[] {
  const text = line.trim()
  const cols = pipes(text)
  let start = 0
  const cells: string[] = []
  for (const pos of cols) {
    if (pos > 0) cells.push(text.slice(start, pos).trim())
    start = pos + 1
  }
  if (start < text.length) cells.push(text.slice(start).trim())
  return cells
}

function cellStart(line: string, col: number) {
  const dividers = pipes(line)
  const index = line.trimStart().startsWith("|") ? col : col - 1
  return index < 0 ? 0 : (dividers[index] ?? line.length - 1) + 1
}

export function parseAlign(cell: string): ColAlign {
  const value = cell.trim()
  const left = value.startsWith(":")
  const right = value.endsWith(":")
  if (left && right) return "center"
  if (right) return "right"
  if (left) return "left"
  return "none"
}

export type ParsedTableSource = {
  header: string[]
  aligns: ColAlign[]
  rows: string[][]
}

/** Parse a markdown pipe-table string into header / aligns / body rows. */
export function parseTableSource(source: string): ParsedTableSource | null {
  const lines = source.split("\n").map((line) => line.trim()).filter(Boolean)
  if (lines.length < 2 || !lines[0].includes("|")) return null
  if (!isSepLine(lines[1])) return null
  const header = splitRow(lines[0])
  if (!header.length) return null
  const aligns = fitRow(splitRow(lines[1]).map(parseAlign), header.length).map((item) => (item as ColAlign) || "none")
  const rows = lines.slice(2).map((line) => fitRow(splitRow(line), header.length))
  return { header, aligns, rows }
}

/** Map a visual table cell to a caret position inside the matching source cell. */
export function positionForTableCell(doc: Text, tablePos: number, row: number, col: number): number {
  const table = findTableAt(doc, tablePos)
  if (!table) return tablePos
  const width = normalizeWidth(table.header, table.rows)
  const targetRow = Math.max(0, Math.min(row, table.rows.length))
  const targetCol = Math.max(0, Math.min(col, width - 1))
  const text = doc.sliceString(table.from, table.to)
  const lines = text.split("\n")
  const lineIndex = targetRow === 0 ? 0 : targetRow + 1 // skip separator
  const line = lines[Math.min(lineIndex, lines.length - 1)] ?? ""
  let anchor = table.from
  for (let index = 0; index < Math.min(lineIndex, lines.length); index += 1) anchor += lines[index].length + 1
  let offset = cellStart(line, targetCol)
  while (offset < line.length && line[offset] === " ") offset += 1
  return anchor + Math.min(offset, line.length)
}

function alignToken(align: ColAlign, width = 3): string {
  // GFM / our table finder require at least three dashes in every separator cell.
  // Short first columns used to emit `:--` / `:-:` and break the whole table.
  const size = Math.max(3, width)
  if (align === "left") return `:${"-".repeat(Math.max(3, size - 1))}`
  if (align === "right") return `${"-".repeat(Math.max(3, size - 1))}:`
  if (align === "center") return `:${"-".repeat(Math.max(3, size - 2))}:`
  return "-".repeat(size)
}

function normalizeWidth(header: string[], rows: string[][]): number {
  return Math.max(header.length, ...rows.map((row) => row.length), 1)
}

function fitRow(cells: string[], width: number): string[] {
  const next = cells.slice(0, width)
  while (next.length < width) next.push("")
  return next
}

export function serializeTable(header: string[], aligns: ColAlign[], rows: string[][]): string {
  const width = normalizeWidth(header, rows)
  const head = fitRow(header, width)
  const body = rows.map((row) => fitRow(row, width))
  const align = fitRow(
    aligns.map((item) => item),
    width,
  ).map((item) => (item as ColAlign) || "none")

  const colWidths = Array.from({ length: width }, (_, index) => {
    const values = [head[index], ...body.map((row) => row[index])]
    return Math.max(3, ...values.map((value) => value.length))
  })

  const line = (cells: string[]) =>
    `| ${cells.map((cell, index) => cell.padEnd(colWidths[index], " ")).join(" | ")} |`

  const sep = `| ${align.map((item, index) => alignToken(item, colWidths[index])).join(" | ")} |`
  return [line(head), sep, ...body.map(line)].join("\n")
}

function columnAt(lineText: string, offsetInLine: number): number {
  const boundaries = pipes(lineText).filter(i => i < offsetInLine)
  return Math.max(0, boundaries.length - Number(lineText.trimStart().startsWith("|")))
}

export function findTableAt(doc: Text, pos: number): MdTable | null {
  if (doc.length === 0) return null
  const startLine = doc.lineAt(Math.max(0, Math.min(pos, doc.length)))
  if (!isPipeLine(startLine.text) && pos > 0) {
    const prev = doc.lineAt(Math.max(0, pos - 1))
    if (!isPipeLine(prev.text)) return null
  }

  let lineNo = doc.lineAt(Math.max(0, Math.min(pos, doc.length))).number
  if (!isPipeLine(doc.line(lineNo).text)) {
    if (lineNo > 1 && isPipeLine(doc.line(lineNo - 1).text)) lineNo -= 1
    else return null
  }

  let top = lineNo
  while (top > 1 && isPipeLine(doc.line(top - 1).text)) top -= 1
  let bottom = lineNo
  while (bottom < doc.lines && isPipeLine(doc.line(bottom + 1).text)) bottom += 1

  const block: { number: number; text: string }[] = []
  for (let number = top; number <= bottom; number += 1) {
    block.push({ number, text: doc.line(number).text })
  }
  if (block.length < 2) return null

  let sepIndex = block.findIndex((line) => isSepLine(line.text))
  if (sepIndex < 0) return null
  if (sepIndex === 0) {
    // Rare: caret on separator with header above already included
    return null
  }

  const header = splitRow(block[sepIndex - 1].text)
  const aligns = splitRow(block[sepIndex].text).map(parseAlign)
  const rows = block.slice(sepIndex + 1).map((line) => splitRow(line.text))
  if (!header.length) return null

  const from = doc.line(block[sepIndex - 1].number).from
  const last = block[block.length - 1]
  const to = doc.line(last.number).to

  const caretLine = doc.lineAt(Math.max(from, Math.min(pos, to)))
  const relative = block.findIndex((line) => line.number === caretLine.number)
  let row = 0
  if (relative < sepIndex) row = 0
  else if (relative === sepIndex) row = 0
  else row = relative - sepIndex
  const col = Math.min(
    Math.max(header.length, ...rows.map((item) => item.length)) - 1,
    columnAt(caretLine.text, Math.max(0, pos - caretLine.from)),
  )

  return {
    from,
    to,
    header,
    aligns: fitRow(aligns, header.length).map((item) => (item as ColAlign) || "none"),
    rows: rows.map((item) => fitRow(item, header.length)),
    row: Math.max(0, Math.min(row, rows.length)),
    col: Math.max(0, col),
  }
}

function applyTable(view: EditorView, table: MdTable, header: string[], aligns: ColAlign[], rows: string[][], prefer: { row: number; col: number }) {
  const text = serializeTable(header, aligns, rows)
  const width = normalizeWidth(header, rows)
  const targetRow = Math.max(0, Math.min(prefer.row, rows.length))
  const targetCol = Math.max(0, Math.min(prefer.col, width - 1))
  // Place caret roughly in the chosen cell of the serialized table.
  const lines = text.split("\n")
  const lineIndex = targetRow === 0 ? 0 : targetRow + 1 // skip separator
  const line = lines[Math.min(lineIndex, lines.length - 1)] ?? ""
  let anchor = table.from
  for (let index = 0; index < Math.min(lineIndex, lines.length); index += 1) anchor += lines[index].length + 1
  let offset = cellStart(line, targetCol)
  while (offset < line.length && line[offset] === " ") offset += 1
  const top = view.scrollDOM.scrollTop
  view.dispatch({
    annotations: isolateHistory.of("full"),
    changes: { from: table.from, to: table.to, insert: text },
    selection: { anchor: anchor + Math.min(offset, line.length) },
    scrollIntoView: false,
  })
  if (Math.abs(view.scrollDOM.scrollTop - top) > 0.5) view.scrollDOM.scrollTop = top
  view.focus()
}

export function insertRow(view: EditorView, table: MdTable, where: "above" | "below"): boolean {
  const width = normalizeWidth(table.header, table.rows)
  const empty = Array.from({ length: width }, () => "")
  const rows = [...table.rows]
  // table.row: 0 = header, 1 = rows[0], ...
  let at = 0
  if (table.row <= 0) at = 0
  else at = where === "above" ? table.row - 1 : table.row
  at = Math.max(0, Math.min(at, rows.length))
  rows.splice(at, 0, empty)
  const nextRow = table.row <= 0 ? 1 : where === "above" ? table.row : table.row + 1
  applyTable(view, table, table.header, table.aligns, rows, { row: nextRow, col: table.col })
  return true
}

export function insertColumn(view: EditorView, table: MdTable, where: "left" | "right"): boolean {
  const at = where === "left" ? table.col : table.col + 1
  const header = [...table.header]
  const aligns = [...table.aligns]
  header.splice(at, 0, "")
  aligns.splice(at, 0, "none")
  const rows = table.rows.map((row) => {
    const next = [...row]
    next.splice(at, 0, "")
    return next
  })
  applyTable(view, table, header, aligns, rows, { row: table.row, col: at })
  return true
}

export function moveRow(view: EditorView, table: MdTable, direction: -1 | 1): boolean {
  if (table.row <= 0) return false
  const index = table.row - 1
  const target = index + direction
  if (target < 0 || target >= table.rows.length) return false
  const rows = [...table.rows]
  const [item] = rows.splice(index, 1)
  rows.splice(target, 0, item)
  applyTable(view, table, table.header, table.aligns, rows, { row: target + 1, col: table.col })
  return true
}

export function moveColumn(view: EditorView, table: MdTable, direction: -1 | 1): boolean {
  const target = table.col + direction
  if (target < 0 || target >= table.header.length) return false
  const swap = <T,>(list: T[]) => {
    const next = [...list]
    const [item] = next.splice(table.col, 1)
    next.splice(target, 0, item)
    return next
  }
  applyTable(view, table, swap(table.header), swap(table.aligns), table.rows.map(swap), {
    row: table.row,
    col: target,
  })
  return true
}

export function deleteRow(view: EditorView, table: MdTable): boolean {
  if (table.row <= 0 || table.row > table.rows.length) return false
  const index = table.row - 1
  const rows = table.rows.filter((_, i) => i !== index)
  applyTable(view, table, table.header, table.aligns, rows, {
    row: Math.min(table.row, rows.length),
    col: table.col,
  })
  return true
}

export function deleteColumn(view: EditorView, table: MdTable): boolean {
  if (table.header.length <= 1) return false
  const drop = <T,>(list: T[]) => list.filter((_, index) => index !== table.col)
  applyTable(view, table, drop(table.header), drop(table.aligns), table.rows.map(drop), {
    row: table.row,
    col: Math.min(table.col, table.header.length - 2),
  })
  return true
}

export function setColumnAlign(view: EditorView, table: MdTable, align: ColAlign): boolean {
  const aligns = [...table.aligns]
  while (aligns.length < table.header.length) aligns.push("none")
  aligns[table.col] = align
  applyTable(view, table, table.header, aligns, table.rows, { row: table.row, col: table.col })
  return true
}

export function cellSource(value: string) {
  return value.trim().replace(/\r?\n/g, "<br>").replace(/(\\*)\|/g, (match, slashes) =>
    slashes.length % 2 ? match : slashes + "\\|")
}

// Excel quotes fields containing line breaks and doubles embedded quotes.
export function sheetRows(text: string): string[][] | null {
  if (!text.includes("\t") || text.length > 1_000_000) return null
  const raw = text.replace(/\r\n?/g, "\n").replace(/\n$/, "")
  const rows: string[][] = [[]]
  let value = "", quoted = false
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i]
    if (ch === '"' && (quoted || !value)) {
      if (quoted && raw[i + 1] === '"') { value += '"'; i++ }
      else quoted = !quoted
    } else if (!quoted && (ch === "\n" || ch === "\t")) {
      rows[rows.length - 1].push(cellSource(value))
      value = ""
      if (ch === "\n") rows.push([])
    } else value += ch
  }
  rows[rows.length - 1].push(cellSource(value))
  return !quoted && rows.length <= 5000 && rows[0].length <= 256 && rows[0].length > 1 && rows.every(r => r.length === rows[0].length) ? rows : null
}

export function pasteCells(view: EditorView, pos: number, row: number, col: number, values: string[][]) {
  const table = findTableAt(view.state.doc, pos)
  if (!table || view.state.readOnly) return false
  const grid = [table.header, ...table.rows]
  const width = Math.max(table.header.length, col + values[0].length)
  while (grid.length < row + values.length) grid.push([])
  const padded = grid.map(line => fitRow(line, width))
  values.forEach((cells, y) => cells.forEach((value, x) => { padded[row + y][col + x] = value }))
  applyTable(view, table, padded[0], table.aligns, padded.slice(1), { row, col })
  return true
}

export function setCellValue(view: EditorView, tablePos: number, row: number, col: number, value: string, append = false): boolean {
  if (view.state.readOnly) return false
  const table = findTableAt(view.state.doc, tablePos)
  if (!table) return false
  const width = normalizeWidth(table.header, table.rows)
  const targetRow = Math.max(0, Math.min(row, table.rows.length))
  const targetCol = Math.max(0, Math.min(col, width - 1))
  const clean = cellSource(value)
  const header = [...table.header]
  const rows = table.rows.map((item) => [...item])
  if (append) rows.push(Array(width).fill(""))
  if (targetRow === 0) header[targetCol] = clean
  else rows[targetRow - 1][targetCol] = clean
  applyTable(view, table, header, table.aligns, rows, { row: targetRow, col: targetCol })
  return true
}

export function formatTable(view: EditorView, table: MdTable): boolean {
  applyTable(view, table, table.header, table.aligns, table.rows, { row: table.row, col: table.col })
  return true
}

export function deleteTable(view: EditorView, table: MdTable): boolean {
  const before = table.from > 0 ? view.state.doc.sliceString(table.from - 1, table.from) : ""
  const after = table.to < view.state.doc.length ? view.state.doc.sliceString(table.to, table.to + 1) : ""
  let from = table.from
  let to = table.to
  if (before === "\n") from -= 1
  if (after === "\n") to += 1
  view.dispatch({
    changes: { from, to, insert: "" },
    selection: { anchor: Math.max(0, from) },
  })
  view.focus()
  return true
}

export function copyTable(view: EditorView, table: MdTable): boolean {
  const text = view.state.doc.sliceString(table.from, table.to)
  void navigator.clipboard.writeText(text)
  return true
}

export function canTableAction(table: MdTable, action: string) {
  switch (action) {
    case "delRow": return table.row > 0 && table.row <= table.rows.length
    case "delCol": return table.header.length > 1
    case "rowUp": return table.row > 1
    case "rowDown": return table.row > 0 && table.row < table.rows.length
    case "colLeftMove": return table.col > 0
    case "colRightMove": return table.col + 1 < table.header.length
    default: return true
  }
}

export function tableAction(
  view: EditorView,
  action:
    | "rowAbove"
    | "rowBelow"
    | "colLeft"
    | "colRight"
    | "rowUp"
    | "rowDown"
    | "colLeftMove"
    | "colRightMove"
    | "delRow"
    | "delCol"
    | "copy"
    | "format"
    | "delete"
    | "alignLeft"
    | "alignCenter"
    | "alignRight",
): boolean {
  // Copy is fine while reading; every mutating table op must respect read-only.
  if (view.state.readOnly && action !== "copy") return false
  const table = findTableAt(view.state.doc, view.state.selection.main.head)
  if (!table || !canTableAction(table, action)) return false
  switch (action) {
    case "rowAbove":
      return insertRow(view, table, "above")
    case "rowBelow":
      return insertRow(view, table, "below")
    case "colLeft":
      return insertColumn(view, table, "left")
    case "colRight":
      return insertColumn(view, table, "right")
    case "rowUp":
      return moveRow(view, table, -1)
    case "rowDown":
      return moveRow(view, table, 1)
    case "colLeftMove":
      return moveColumn(view, table, -1)
    case "colRightMove":
      return moveColumn(view, table, 1)
    case "delRow":
      return deleteRow(view, table)
    case "delCol":
      return deleteColumn(view, table)
    case "copy":
      return copyTable(view, table)
    case "format":
      return formatTable(view, table)
    case "delete":
      return deleteTable(view, table)
    case "alignLeft":
      return setColumnAlign(view, table, "left")
    case "alignCenter":
      return setColumnAlign(view, table, "center")
    case "alignRight":
      return setColumnAlign(view, table, "right")
    default:
      return false
  }
}
