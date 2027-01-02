/** @vitest-environment jsdom */
import { undo } from "@codemirror/commands"
import { EditorView } from "@codemirror/view"
import { afterEach, expect, it, vi } from "vitest"
import { editorBridge } from "./bridge"
import { pasteClipboard } from "./clipboard"
import { editorExtensions, modeEffects } from "./setup"

let view: EditorView
const md = "名称 | 数量\n:-- | --:\n甲 | 2"
const html = "<table><tr><td>名称</td><td>数量</td></tr><tr><td>甲</td><td>2</td></tr></table>"
const tsv = "名称\t数量\r\n甲\t2\r\n"
const webRows = '<div role="row"><div role="columnheader">名称</div><div role="columnheader">数量</div></div>\n' +
  '<div role="row"><div role="cell">甲</div><div role="cell">2</div></div>'

function mount(doc = "", anchor = doc.length, head = anchor) {
  view = new EditorView({ parent: document.body, doc, extensions: editorExtensions([]) })
  view.dispatch({ selection: { anchor, head } })
  return vi.spyOn(editorBridge, "onImage")
}

function paste(formats: Record<string, string | undefined>, png = false, target: Element = view.contentDOM) {
  const event = new Event("paste", { bubbles: true, cancelable: true })
  Object.defineProperty(event, "clipboardData", { value: {
    types: Object.keys(formats),
    files: png ? [new File(["preview"], "image.png", { type: "image/png" })] : [],
    getData: (type: string) => formats[type] ?? "",
  } })
  target.dispatchEvent(event)
  expect(event.defaultPrevented).toBe(true)
}

function cells() {
  return [...view.dom.querySelectorAll("th, td")].map(cell => cell.textContent)
}

afterEach(() => {
  view.destroy()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it.each([
  ["正文", 2, 2, "正文\n\n" + md + "\n"],
  ["前后", 1, 1, "前\n\n" + md + "\n\n后"],
  ["前旧后", 1, 2, "前\n\n" + md + "\n\n后"],
  ["前\n\n后", 2, 2, "前\n\n" + md + "\n\n后"],
] as const)("keeps a Markdown table separate in %s", (doc, anchor, head, expected) => {
  mount(doc, anchor, head)
  paste({ "text/plain": md.replaceAll("\n", "\r\n"), "text/html": "<pre>source</pre>" })
  expect(view.state.sliceDoc()).toBe(expected)
  expect(cells()).toEqual(["名称", "数量", "甲", "2"])
  undo(view)
  expect(view.state.sliceDoc()).toBe(doc)
})

it.each([
  { "text/plain": tsv, "text/html": html },
  { "text/plain": tsv, "text/html": '<a href="file:///image.png">image.png</a>' },
  { "text/html": html },
  { "text/markdown": md, "text/plain": "image.png" },
  { "text/tab-separated-values": tsv },
])("prefers clipboard cells over PNG for %j", formats => {
  const image = mount("旧内容", 0, 3)
  paste(formats, true)
  expect(image).not.toHaveBeenCalled()
  expect(cells()).toEqual(["名称", "数量", "甲", "2"])
})

it.each([
  { "text/plain": "名称\n数量\n甲\n2", "text/html": webRows },
  { "text/html": '<div role="grid">' + webRows + '</div>' },
  { "text/html": webRows.replaceAll('role="row"', 'style="display:table-row"')
    .replace(/role="(?:cell|columnheader)"/g, 'style="display: table-cell"') },
  { "text/html": html.slice(7, -8) },
  { "text/plain": "| 名称 | 数量 |\r\n| 甲 | 2 |", "text/html": "<pre>source</pre>" },
  { "text/plain": "| 名称 | 数量 |\n\n| --- | --- |\n\n| 甲 | 2 |" },
  { "text/plain": "名称\t数量\r\n\r\n甲\t2" },
])("recovers a web selection without relying on the full table wrapper %j", formats => {
  mount("正文")
  paste(formats)
  expect(cells()).toEqual(["名称", "数量", "甲", "2"])
  undo(view)
  expect(view.state.sliceDoc()).toBe("正文")
})

it("preserves surrounding paragraphs and keeps separate grids separate", () => {
  mount()
  paste({ "text/html": "<p>表一</p>" + webRows + "<p>表二</p>" + webRows })
  expect(view.dom.querySelectorAll("table")).toHaveLength(2)
  expect(view.state.sliceDoc()).toMatch(/^表一\n\n\|.*\n.*\n.*\n\n表二\n\n\|/)
})

it("does not infer a grid for ordinary pipes or inconsistent widths", () => {
  mount()
  paste({ "text/plain": "a | b\nc | d" })
  expect(cells()).toEqual([])
  paste({ "text/plain": "| a | b |\n| c | d | e |" })
  expect(cells()).toEqual([])
})

it("pastes one Excel row and preserves empty cells", () => {
  const image = mount()
  paste({ "text/plain": "甲\t\t丙\r\n" }, true)
  expect(image).not.toHaveBeenCalled()
  expect(cells()).toEqual(["甲", "", "丙"])
})

it("keeps a single Excel column and leaves the caret outside the table", () => {
  mount()
  paste({ "text/plain": "名称\r\n甲\r\n乙\r\n" }, true)
  view.dispatch(view.state.replaceSelection("正文"), { userEvent: "input.type" })
  expect(cells()).toEqual(["名称", "甲", "乙"])
  expect(view.state.sliceDoc()).toMatch(/\n\n正文$/)
})

it("preserves quoted line breaks, escaped pipes and quotes in Excel data", () => {
  mount()
  paste({ "text/plain": '名称\t备注\r\n甲|乙\t"第一行\r\n""第二行"""\r\n' }, true)
  expect(view.state.sliceDoc()).toContain('第一行<br>"第二行"')
  expect(cells()[2]).toBe("甲|乙")
})

it("preserves literal quotes and Markdown punctuation from desktop Excel", () => {
  mount()
  paste({
    "text/plain": '字段\t备注\r\n"保留引号"\t**星号**\r\n',
    "text/html": '<table><tr><td>字段</td><td>备注</td></tr><tr><td>&quot;保留引号&quot;</td><td>**星号**</td></tr></table>',
  }, true)
  expect(cells()).toEqual(["字段", "备注", '"保留引号"', "**星号**"])
})

it("strips Excel HTML indentation around a line break in a single cell", () => {
  mount()
  paste({
    "text/plain": '"多行\n末行"\r\n',
    "text/html": "<table><tr><td>多行<br />\r\n    末行</td></tr></table>",
  }, true)
  expect(view.state.sliceDoc()).toContain("多行<br>末行")
})

it("uses the full text grid if the HTML preview is incomplete", () => {
  mount()
  paste({ "text/plain": tsv, "text/html": "<table><tr><td>名称</td></tr></table>" }, true)
  expect(cells()).toEqual(["名称", "数量", "甲", "2"])
})

it("uses Markdown cells in an existing grid without inserting its separator", () => {
  mount("| A | B |\n| --- | --- |\n| x | y |", 2)
  paste({ "text/plain": md })
  expect(cells()).toEqual(["名称", "数量", "甲", "2"])
})

it("accepts HTML-only cells in a live table", () => {
  const image = mount("| A | B |\n| --- | --- |\n| x | y |", 2)
  paste({ "text/html": html }, true, view.dom.querySelector("th")!)
  expect(image).not.toHaveBeenCalled()
  expect(cells()).toEqual(["名称", "数量", "甲", "2"])
})

it("finds a table after a separate preview item in the menu clipboard", async () => {
  mount("正文")
  vi.stubGlobal("navigator", { clipboard: { read: async () => [
    { types: ["image/png"] },
    { types: ["text/markdown"], getType: async () => ({ text: async () => md }) },
  ] } })
  await pasteClipboard(view, true)
  expect(cells()).toEqual(["名称", "数量", "甲", "2"])
})

it.each([true, false])("keeps Excel text literal in code with smart paste %s", smart => {
  const image = mount("~~~\n\n~~~", 4)
  view.dispatch({ effects: modeEffects(false, "", false, undefined, true, smart) })
  paste({ "text/plain": tsv, "text/html": html }, true)
  expect(image).not.toHaveBeenCalled()
  expect(view.state.sliceDoc()).toBe("~~~\n名称\t数量\n甲\t2\n\n~~~")
})

it("still sends a standalone screenshot to the image handler", () => {
  const image = mount()
  paste({}, true)
  expect(image).toHaveBeenCalledOnce()
})
