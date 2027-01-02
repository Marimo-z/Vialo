import { enableCjkStrong } from "./cjkStrong"
import { enableInlineImages } from "./inlineImages"
import { unformattedProse } from "./incrementalProse"
import { ensureSyntaxTree, syntaxTree, language } from "@codemirror/language"
import { GFM, parser } from "@lezer/markdown"
import { isolateHistory } from "@codemirror/commands"
import { StateEffect, StateField, type EditorState, type Text } from "@codemirror/state"
import type { EditorView } from "@codemirror/view"
import MarkdownIt from "markdown-it"

const cellMarkdown = new MarkdownIt({ html: false, linkify: true, breaks: false })
enableCjkStrong(cellMarkdown)
enableInlineImages(cellMarkdown)

// Markdown code spans and escaped tags stay literal.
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
      const table = findTableAt(transaction.state, head)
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

const markdownParser = parser.configure(GFM)

// A table belongs to the item body, not to the checkbox or number itself.
export function nestedTableInsert(state: EditorState, source: string) {
  const { head, empty } = state.selection.main
  const line = state.doc.lineAt(head)
  if (!empty || head !== line.to) return null
  const match = /^((?:[ \t]*>[ \t]?)*)([ \t]*)(?:([-+*]|\d{1,9}[.)])([ \t]+))?/.exec(line.text)!
  const [, quote, indent, marker, space] = match
  if (!quote && !marker) return null
  const prefix = quote + indent + (marker ? " ".repeat(marker.length + space.length) : "")
  const lead = line.text === match[0] ? "" : "\n" + quote.trimEnd() + "\n" + prefix
  return { text: lead + source.split("\n").join("\n" + prefix), offset: lead.length }
}

// The first row starts at the syntax node. Subsequent rows include container markup.
function continuation(line: string) {
  return /^[ \t>]+/.exec(line)?.[0] ?? ""
}

function rowContent(line: string, prefix: string) {
  if (line.startsWith(prefix)) return line.slice(prefix.length)
  return prefix.includes(">") ? line.slice(continuation(line).length) : line.trimStart()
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

export function splitRow(line: string): string[] {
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
  const raw = source.split("\n")
  const prefix = continuation(raw[1] ?? "")
  const lines = raw.map(line => rowContent(line, prefix).trim()).filter(Boolean)
  if (lines.length < 2 || !lines[0].includes("|")) return null
  const separators = splitRow(lines[1])
  if (!lines[1].includes("|") || !separators.every(cell => /^:?-+:?$/.test(cell))) return null
  const header = splitRow(lines[0])
  if (!header.length || separators.length !== header.length) return null
  const aligns = separators.map(parseAlign)
  const rows = lines.slice(2).map((line) => fitRow(splitRow(line), header.length))
  return { header, aligns, rows }
}

/** Map a visual table cell to a caret position inside the matching source cell. */
function cellOffset(line: string, col: number) {
  let offset = cellStart(line, col)
  while (offset < line.length && line[offset] === " ") offset++
  return Math.min(offset, line.length)
}

export function positionForTableCell(input: EditorState | Text, tablePos: number, row: number, col: number): number {
  const table = findTableAt(input, tablePos)
  if (!table) return tablePos
  const doc = "doc" in input ? input.doc : input
  const first = doc.lineAt(table.from)
  const index = Math.max(0, Math.min(row, table.rows.length))
  const line = doc.line(first.number + (index ? index + 1 : 0))
  const content = index ? rowContent(line.text, docPrefix(doc, table)) : line.text.slice(table.from - first.from)
  return line.to - content.length + cellOffset(content, Math.max(0, Math.min(col, table.header.length - 1)))
}

function docPrefix(doc: Text, table: MdTable) {
  return continuation(doc.line(doc.lineAt(table.from).number + 1).text)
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

// GFM accepts trailing prose as implicit single-cell rows. Keep that text
// outside the editable widget so rewriting or deleting it cannot swallow prose.
export function tableEnd(doc: Text, from: number, end: number) {
  const separator = doc.lineAt(from).number + 1
  let last = doc.lineAt(end)
  while (last.number > separator && !last.text.includes("|")) last = doc.line(last.number - 1)
  return last.to
}

// Use the same GFM boundaries as live preview. A pipe in a neighboring list
// item, quote or code fence must never extend the editable table range.
export function findTableAt(input: EditorState | Text, pos: number): MdTable | null {
  const state = "doc" in input ? input : null
  const doc = "doc" in input ? input.doc : input
  if (pos < 0 || pos > doc.length || !doc.length) return null
  if (state?.facet(unformattedProse)) return null
  let tree = state?.facet(language) ? syntaxTree(state) : markdownParser.parse(doc.toString())
  if (state && tree.length < doc.length) {
    // A just-pasted header needs at least its delimiter line to become a table.
    const through = doc.line(Math.min(doc.lines, doc.lineAt(pos).number + 1)).to
    tree = ensureSyntaxTree(state, through, 10) ?? tree
  }
  const at = (side: 1 | -1) => {
    let node = tree.resolve(pos, side)
    while (node.name !== "Table" && node.parent) node = node.parent
    return node.name === "Table" ? node : null
  }
  const node = at(1) ?? at(-1)
  if (!node) return null
  const from = node.from
  const to = tableEnd(doc, from, node.to)
  if (pos > to) return null
  const first = doc.lineAt(from)
  const caret = doc.lineAt(pos)
  const parsed = parseTableSource(doc.sliceString(from, to))
  if (!parsed) return null
  const prefix = continuation(doc.line(first.number + 1).text)
  const content = caret.number === first.number ? caret.text.slice(from - first.from) : rowContent(caret.text, prefix)
  const col = columnAt(content, pos - (caret.to - content.length))
  const row = Math.max(0, caret.number - first.number - 1)
  return { from, to, ...parsed, row, col: Math.min(col, parsed.header.length - 1) }
}

function applyTable(view: EditorView, table: MdTable, header: string[], aligns: ColAlign[], rows: string[][], prefer: { row: number; col: number }) {
  const prefix = docPrefix(view.state.doc, table)
  const lines = serializeTable(header, aligns, rows).split("\n")
  const text = lines.join("\n" + prefix)
  const width = normalizeWidth(header, rows)
  const targetRow = Math.max(0, Math.min(prefer.row, rows.length))
  const targetCol = Math.max(0, Math.min(prefer.col, width - 1))
  const index = targetRow ? targetRow + 1 : 0
  const anchor = table.from + text.length - lines.slice(index).join("\n" + prefix).length
    + cellOffset(lines[index], targetCol)
  const top = view.scrollDOM.scrollTop
  view.dispatch({
    annotations: isolateHistory.of("full"),
    changes: { from: table.from, to: table.to, insert: text },
    selection: { anchor },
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
export function sheetRows(text: string, allowColumn = false): string[][] | null {
  if ((!allowColumn && !text.includes("\t")) || text.length > 1_000_000) return null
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
  const grid = rows[0].length > 1 || (allowColumn && rows.length > 1)
  return !quoted && grid && rows.length <= 5000 && rows[0].length <= 256 && rows.every(r => r.length === rows[0].length) ? rows : null
}

export function pasteCells(view: EditorView, pos: number, row: number, col: number, values: string[][]) {
  const table = findTableAt(view.state, pos)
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
  const table = findTableAt(view.state, tablePos)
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
  const doc = view.state.doc
  const first = doc.lineAt(table.from)
  // Remove one line break only. Keep adjacent list items on separate lines.
  const from = first.from
  const to = Math.min(doc.length, table.to + 1)
  view.dispatch({
    changes: { from, to, insert: "" },
    selection: { anchor: Math.max(0, from) },
  })
  view.focus()
  return true
}

export function copyTable(view: EditorView, table: MdTable): boolean {
  const prefix = docPrefix(view.state.doc, table)
  const text = view.state.sliceDoc(table.from, table.to).split("\n")
    .map((line, i) => i ? rowContent(line, prefix) : line).join("\n")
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
  target?: MdTable,
): boolean {
  // Copy is fine while reading; every mutating table op must respect read-only.
  if (view.state.readOnly && action !== "copy") return false
  const table = target ?? findTableAt(view.state, view.state.selection.main.head)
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

export function extendTable(view: EditorView, table: MdTable, columns: boolean, count: number) {
  if (view.state.readOnly || !Number.isInteger(count) || count < 1 || count > 100) return
  const width = normalizeWidth(table.header, table.rows)
  const header = fitRow(table.header, width)
  const aligns = Array.from({ length: width }, (_, i) => table.aligns[i] ?? "none")
  const rows = table.rows.map(row => fitRow(row, width))
  for (let i = 0; i < count; i++) {
    if (columns) {
      header.push("")
      aligns.push("none")
      rows.forEach(row => row.push(""))
    } else rows.push(Array(width).fill(""))
  }
  applyTable(view, table, header, aligns, rows, columns
    ? { row: table.row, col: width } : { row: table.rows.length + 1, col: table.col })
}

export function reorderTable(view: EditorView, table: MdTable, columns: boolean, target: number) {
  const source = columns ? table.col : table.row - 1
  if (view.state.readOnly || source < 0 || target === source || target < 0 ||
    target >= (columns ? table.header.length : table.rows.length)) return
  function move<T>(items: T[]) {
    const next = items.slice()
    next.splice(target, 0, ...next.splice(source, 1))
    return next
  }
  if (columns) {
    const width = normalizeWidth(table.header, table.rows)
    const aligns = Array.from({ length: width }, (_, i) => table.aligns[i] ?? "none")
    applyTable(view, table, move(fitRow(table.header, width)), move(aligns),
      table.rows.map(row => move(fitRow(row, width))), { row: table.row, col: target })
  } else applyTable(view, table, table.header, table.aligns, move(table.rows), { row: target + 1, col: table.col })
}
