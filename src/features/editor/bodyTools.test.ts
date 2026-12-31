import { edgeSpeed } from "./bodyTools"
import { renderMarkdown } from "../export/markdown"
import { renderTableCellHtml } from "./tableOps"
/** @vitest-environment jsdom */
import { afterEach, expect, it } from "vitest"
import { undo } from "@codemirror/commands"
import { Text } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { blockAt, moveBlock } from "./bodyBlocks"
import { formatPicture, pandocPictures, picture } from "./bodyImages"
import { editorExtensions, modeEffects } from "./setup"
import { extendTable, findTableAt, reorderTable } from "./tableOps"

let v: EditorView
function mount(doc: string) {
  v = new EditorView({ parent: document.body, doc, extensions: editorExtensions([]) })
}
afterEach(() => v?.destroy())
const table = "| A | B |\n| :--- | ---: |\n| a | b |"
it("targets the second table, groups appends and moves column alignment", () => {
  const source = table + "\n\nbetween\n\n" + table
  mount(source)
  const pos = source.lastIndexOf("| A")
  const read = () => findTableAt(v.state, pos)!
  extendTable(v, read(), false, 3)
  expect(read().rows.length).toBe(4)
  expect(v.state.sliceDoc(0, pos)).toBe(source.slice(0, pos))
  undo(v)
  expect(v.state.sliceDoc()).toBe(source)
  reorderTable(v, { ...read(), col: 0 }, true, 1)
  expect(read()).toMatchObject({ header: ["B", "A"], aligns: ["right", "left"], rows: [["b", "a"]] })
  const current = v.state.doc
  extendTable(v, read(), true, 0)
  reorderTable(v, { ...read(), row: 0 }, false, 0)
  expect(v.state.doc).toBe(current)
})
it("moves paragraphs with their continuations and rotates whitespace", () => {
  const doc = Text.of(["a", "b", "", "c"])
  expect(moveBlock(doc, blockAt(doc, 2), blockAt(doc, 5), true)?.text).toBe("c\n\na\nb")
})
it("uses real heading boundaries including child sections", () => {
  const doc = Text.of(["# A", "", "~~~", "## fake", "# fake", "~~~", "## A1", "body", "", "# B", "last"])
  const a = blockAt(doc, 0, true),
    b = blockAt(doc, doc.line(10).from, true)
  expect(a.to).toBe(doc.line(8).to)
  expect(blockAt(doc, 0).to).toBe(3)
  expect(moveBlock(doc, a, b, true)?.text).toBe("# B\nlast\n\n" + doc.sliceString(0, a.to))
})
it("carries nested tasks and reindents their continuations", () => {
  const doc = Text.of(["- first", "- [x] second", "  - nested", "    more"])
  const b = blockAt(doc, doc.line(2).from)
  expect(moveBlock(doc, b, b, false, 1)?.text).toBe("- first\n  - [x] second\n    - nested\n      more")
})
it("preserves ordered list starting numbers when moving the first item", () => {
  const custom = Text.of(["7. x", "8. y"])
  expect(moveBlock(custom, blockAt(custom, 5), blockAt(custom, 0), false)?.text).toBe("7. y\n8. x")
  const doc = Text.of(["1. one", "2. two", "3. three"])
  expect(moveBlock(doc, blockAt(doc, 0), blockAt(doc, doc.line(3).from), true)?.text).toBe(
    "1. two\n2. three\n3. one",
  )
})
it("round trips local image attributes and skips code examples", () => {
  const raw = '![图 & 表](<./资源/图 片.png> "示例")'
  const html = formatPicture({ ...picture(raw)!, width: 480, align: "center" })
  expect(formatPicture(picture(html)!, true)).toBe(raw)
  expect(pandocPictures(html + "\n\n~~~\n" + html + "\n~~~")).toBe(raw + "\n\n~~~\n" + html + "\n~~~")
})
it.each([
  ["$x$", ".vp-math"],
  ["![x](x.png)", ".vp-figure"],
  ['<p align="center"><img src="x.png" alt="x" width="120"></p>', ".vp-html"],
])("selects then edits %s", (src, selector) => {
  mount("intro\n\n" + src)
  const el = v.dom.querySelector<HTMLElement>(selector)!
  const click = (detail: number) => {
    el.dispatchEvent(new MouseEvent("mousedown", { detail }))
    el.dispatchEvent(new MouseEvent("click", { bubbles: true, detail }))
  }
  click(1)
  expect(v.dom.querySelector(".bt-selected")).toBeTruthy()
  expect(v.state.selection.main.head).toBe(0)
  click(2)
  expect(v.dom.querySelector(selector)).toBeNull()
})
it("removes the overlay on source switch", () => {
  mount("text")
  v.dispatch({ effects: modeEffects(true, "") })
  expect(document.querySelector(".body-tools")).toBeNull()
})

it("commits a draft before mapping the other table and isolates the two undo steps", () => {
  mount(table + "\n\nbetween\n\n" + table)
  const first = v.dom.querySelector("td")!
  first.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }))
  first.textContent = "已编辑"
  const second = v.dom.querySelectorAll("tbody")[1].querySelector("td")!
  second.dispatchEvent(new PointerEvent("pointermove", { bubbles: true }))
  const bar = document.querySelector<HTMLButtonElement>(".bt-right")!
  bar.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }))
  bar.click()
  const text = v.state.sliceDoc()
  expect(text).toContain("已编辑")
  expect(findTableAt(v.state, text.lastIndexOf("| A"))!.header).toHaveLength(3)
  undo(v)
  expect(v.state.sliceDoc()).toContain("已编辑")
  expect(v.state.sliceDoc().endsWith(table)).toBe(true)
  undo(v)
  expect(v.state.sliceDoc()).toBe(table + "\n\nbetween\n\n" + table)
})
it("leaves the document untouched on reverse drag, Escape and read-only hover", () => {
  mount(table)
  function drag(dx: number, cancel: boolean) {
    v.dom.querySelector("td")!.dispatchEvent(new PointerEvent("pointermove", { bubbles: true }))
    const bar = document.querySelector<HTMLButtonElement>(".bt-right")!
    bar.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }))
    bar.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, clientX: dx }))
    if (cancel) document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))
    document.dispatchEvent(new PointerEvent("pointerup", { bubbles: true }))
    expect(v.state.sliceDoc()).toBe(table)
  }
  drag(-90, false)
  drag(75, true)
  v.dispatch({ effects: modeEffects(false, "", false, undefined, true, true, true) })
  v.dom.querySelector("td")!.dispatchEvent(new PointerEvent("pointermove", { bubbles: true }))
  expect(document.querySelector(".bt-add")).toBeNull()
})

it("outdents children of ordered items to the parent marker", () => {
  const doc = Text.of(["1. parent", "   - child", "     - leaf"])
  const child = blockAt(doc, doc.line(2).from)
  expect(moveBlock(doc, child, child, false, -1)?.text).toBe("1. parent\n- child\n  - leaf")
})

it("keeps both add bars mounted across cells and removes only the paragraph insert button", () => {
  mount("intro\n\n" + table)
  const hover = (el: Element) =>
    el.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, clientX: 200, clientY: 200 }))
  hover(v.dom.querySelector(".cm-line")!)
  expect(document.querySelector(".body-tools .bt-grab")).toBeTruthy()
  expect(document.querySelector(".body-tools")!.textContent).not.toContain("+")
  v.scrollDOM.getBoundingClientRect = () => new DOMRect(0, 80, 600, 520)
  hover(v.dom.querySelector("th")!)
  const bars = document.querySelectorAll(".bt-add")
  expect(bars).toHaveLength(2)
  hover(v.dom.querySelector("td:last-child")!)
  expect(document.querySelector(".bt-add")).toBe(bars[0])
  expect(document.querySelector(".bt-right")).toBe(bars[1])
})
it("clips the column drag marker to a tall table's visible area", () => {
  mount(table)
  v.scrollDOM.getBoundingClientRect = () => new DOMRect(0, 80, 600, 520)
  for (const el of v.dom.querySelectorAll(".vp-table-wrap,table"))
    el.getBoundingClientRect = () => new DOMRect(50, 350, 400, 1200)
  const header = v.dom.querySelectorAll("th")
  header.forEach((cell, i) => (cell.getBoundingClientRect = () => new DOMRect(50 + 200 * i, 350, 200, 40)))
  header[1].dispatchEvent(new PointerEvent("pointermove", { bubbles: true }))
  const handle = document.querySelectorAll(".bt-edge")[1]
  handle.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, clientX: 350 }))
  document.dispatchEvent(new PointerEvent("pointermove", { clientX: 100, clientY: 350 }))
  const mark = document.querySelector<HTMLElement>(".bt-mark")!
  expect(mark.style.top).toBe("350px")
  expect(mark.style.height).toBe("250px")
  expect(mark.style.left).toBe("50px")
  document.dispatchEvent(new PointerEvent("pointerup"))
  expect(findTableAt(v.state, 0)?.header).toEqual(["B", "A"])
})

it("keeps the same grip for headings and prose with a separate fold button", () => {
  mount("### Heading\n\nParagraph")
  const lines = v.contentDOM.querySelectorAll<HTMLElement>(".cm-line")
  for (const line of [lines[0], lines[2]]) {
    line.getBoundingClientRect = () => new DOMRect(100, 180, 400, 32)
  }
  const heading = hoverBlock(lines[0])!
  expect(document.querySelector(".bt-heading-fold")?.textContent).toBe("H3")
  const prose = hoverBlock(lines[2])!
  expect(document.querySelector(".bt-heading-fold")).toBeNull()
  expect(heading.dataset.tip).toContain("Alt")
  expect(prose.dataset.tip).not.toContain("Alt")
  expect(prose.dataset.tip).not.toContain("·")
  expect(prose.style.left).toBe(heading.style.left)
  expect(document.querySelectorAll(".bt-block-grip")).toHaveLength(1)
  expect(v.contentDOM.querySelector("[data-line-mark]")).toBeNull()
})

it("folds a section including children and skips hidden lines on vertical navigation", () => {
  const doc = "### Title\n\nBody\n\n#### Child\n\nMore\n\n### Next\n\nEnd"
  mount(doc)
  v.dispatch({ selection: { anchor: doc.indexOf("Body") } })
  const heading = v.contentDOM.querySelector<HTMLElement>("[data-line-level]")!
  heading.getBoundingClientRect = () => new DOMRect(100, 180, 400, 32)
  hoverBlock(heading)
  const badge = document.querySelector<HTMLButtonElement>(".bt-heading-fold")!
  badge.click()
  expect(badge.getAttribute("aria-expanded")).toBe("false")
  expect(v.contentDOM.textContent).not.toContain("Child")
  expect(v.contentDOM.textContent).toContain("Next")
  expect(v.state.selection.main.head).toBe(9)
  v.contentDOM.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }))
  expect(v.state.selection.main.head).toBe(doc.indexOf("Next"))
  v.contentDOM.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }))
  expect(v.state.selection.main.head).toBe(9)
  expect(v.contentDOM.querySelector(".cm-foldPlaceholder")).not.toBeNull()
  badge.click()
  expect(badge.getAttribute("aria-expanded")).toBe("true")
  expect(v.contentDOM.textContent).toContain("Child")
  badge.click()
  const expand = v.contentDOM.querySelector<HTMLButtonElement>("button.cm-foldPlaceholder")!
  expect(expand.getAttribute("aria-label")).toBeTruthy()
  expand.click()
  expect(v.contentDOM.querySelector(".cm-foldPlaceholder")).toBeNull()
  expect(v.contentDOM.textContent).toContain("Child")
  expect(v.state.sliceDoc()).toBe(doc)
})

it("hides the entire grip when a line crosses the status bar", () => {
  mount("### Title\n\nBody")
  v.scrollDOM.getBoundingClientRect = () => new DOMRect(0, 80, 600, 520)
  const lines = v.contentDOM.querySelectorAll<HTMLElement>(".cm-line")
  lines[0].getBoundingClientRect = () => new DOMRect(100, 550, 400, 32)
  lines[2].getBoundingClientRect = () => new DOMRect(100, 582, 400, 32)
  expect(hoverBlock(lines[0])).toBeTruthy()
  expect(hoverBlock(lines[2])).toBeNull()
})

it("uses one marker and one conversion flyout for a paragraph with continuations", () => {
  mount("one\ntwo\n\nnext")
  const lines = v.contentDOM.querySelectorAll(".cm-line")
  for (const line of [lines[0], lines[1]]) {
    line.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, clientX: 80, clientY: 80 }))
  }
  expect(document.querySelectorAll(".bt-block-grip")).toHaveLength(1)
  document.querySelector<HTMLButtonElement>(".bt-block-grip")!.click()
  const trigger = document.querySelector<HTMLButtonElement>(".line-block-menu > button")!
  const sub = document.querySelector<HTMLElement>(".line-conversions")!
  expect(sub.hidden).toBe(true)
  trigger.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }))
  expect(document.activeElement).toBe(sub.querySelector('[aria-checked="true"]'))
  expect(sub.querySelectorAll("[role=menuitemradio]")).toHaveLength(7)
  sub.querySelectorAll("button")[9].click()
  expect(v.state.sliceDoc()).toBe("- [ ] one\n- [ ] two\n\nnext")
  undo(v)
  expect(v.state.sliceDoc()).toBe("one\ntwo\n\nnext")
})
it("inserts a blank paragraph below the whole block without replacing a selection", () => {
  mount("first\ncontinued\n\nsecond")
  v.dispatch({ selection: { anchor: 0, head: 4 } })
  v.contentDOM.querySelector(".cm-line")!.dispatchEvent(new PointerEvent("pointermove", { bubbles: true }))
  document.querySelector<HTMLButtonElement>(".bt-block-grip")!.click()
  document.querySelectorAll<HTMLButtonElement>(".line-block-menu > button")[1].click()
  expect(v.state.sliceDoc()).toBe("first\ncontinued\n\n\n\nsecond")
  expect(v.state.selection.main.head).toBe("first\ncontinued\n\n".length)
})

function hoverBlock(el: Element) {
  el.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, clientX: 250, clientY: 200 }))
  return document.querySelector<HTMLButtonElement>(".bt-block-grip")
}

it.each([
  ["~~~js\nfirst\nsecond\n~~~", ".vp-code-line"],
  ["> first\n> second", ".vp-quote"],
  ["> [!NOTE]\n> second", ".vp-quote"],
  ["- first\n  continued", ".vp-list"],
])("keeps one handle for all lines of %s", (source, selector) => {
  mount("intro\n\n" + source)
  const lines = v.dom.querySelectorAll(selector)
  expect(lines).toHaveLength(2)
  const first = hoverBlock(lines[0])
  expect(first).toBeTruthy()
  expect(hoverBlock(lines[1])).toBe(first)
  expect(document.querySelectorAll(".body-tools > button")).toHaveLength(1)
})

it("centers table controls on the header and waits for keyboard navigation before highlighting", () => {
  mount(table)
  v.scrollDOM.getBoundingClientRect = () => new DOMRect(0, 80, 600, 520)
  v.dom.querySelector("thead tr")!.getBoundingClientRect = () => new DOMRect(100, 200, 400, 40)
  const grip = hoverBlock(v.dom.querySelector("td")!)!
  expect(grip.style.top).toBe("209px")
  grip.click()
  const menu = document.querySelector(".bt-menu")!
  expect(document.activeElement).toBe(menu)
  menu.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }))
  expect(document.activeElement).toBe(menu.querySelector("button"))
})

it("skips a single prose gap while retaining code and editable blank paragraphs", () => {
  mount("A\n\nB\n\n\nC\n\n~~~\nx\n\ny\n~~~")
  const gap = v.contentDOM.querySelectorAll(".cm-line")[1]
  expect(hoverBlock(gap)).toBeNull()
  const go = (anchor: number) => v.dispatch({ selection: { anchor }, userEvent: "select" })
  go(2)
  expect(v.state.selection.main.head).toBe(3)
  go(5)
  expect(v.state.selection.main.head).toBe(5)
  const code = v.state.sliceDoc().indexOf("x\n") + 2
  go(code)
  expect(v.state.selection.main.head).toBe(code)
  v.dispatch({ effects: modeEffects(true, "") })
  go(2)
  expect(v.state.selection.main.head).toBe(2)
})

it("groups selected image actions in a single SVG toolbar", () => {
  mount("intro\n\n![image](local.png)")
  v.dom
    .querySelector(".vp-figure")!
    .dispatchEvent(new CustomEvent("vialo-select", { bubbles: true, cancelable: true }))
  expect(document.querySelectorAll(".bt-media")).toHaveLength(1)
  expect(document.querySelectorAll(".bt-media button[aria-label] svg")).toHaveLength(4)
  expect(document.querySelectorAll(".bt-corner")).toHaveLength(4)
})

it("renders bold Chinese labels followed by text consistently without editing Markdown", () => {
  const source = "1. **重点：**测试"
  mount(source)
  expect(v.dom.querySelector(".vp-strong")?.textContent).toBe("重点：")
  expect(v.state.sliceDoc()).toBe(source)
  expect(renderMarkdown(source)).toContain("<strong>重点：</strong>测试")
  expect(renderTableCellHtml("**重点：**测试")).toContain("<strong>重点：</strong>测试")
  expect(renderMarkdown("`**重点：**测试`")).not.toContain("<strong>")
  expect(renderMarkdown("\\**重点：**测试")).not.toContain("<strong>")
})

it.each([
  [table, "td"],
  ["~~~js\nx\n~~~", ".vp-code-line"],
  ["> note", ".vp-quote"],
  ["> [!NOTE]\n> note", ".vp-alert"],
  ["- first", ".vp-list"],
])("uses the shared icon menu for %s", (source, selector) => {
  mount("intro\n\n" + source)
  hoverBlock(v.dom.querySelector(selector)!)!.click()
  const menu = document.querySelector(".bt-menu.ctx-menu.line-block-menu")!
  expect(menu).toBeTruthy()
  for (const b of menu.querySelectorAll("button"))
    expect(b.querySelector("svg path")?.getAttribute("d")).toBeTruthy()
  expect(menu.lastElementChild?.classList.contains("bt-danger")).toBe(true)
})

it("returns focus to the editor after leaving the last table cell with its controls visible", () => {
  mount(table + "\n\n正文")
  for (const key of ["Escape", "Enter"]) {
    const last = v.dom.querySelector("td:last-child")!
    hoverBlock(last)
    last.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }))
    expect(last.classList.contains("is-editing")).toBe(true)
    last.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }))
    expect(v.dom.querySelector(".is-editing")).toBeNull()
    expect(v.dom.querySelector(".vp-table-wrap.is-media-on")).toBeTruthy()
    expect(document.activeElement).toBe(v.contentDOM)
    v.dispatch({ selection: { anchor: v.state.doc.length } })
    expect(v.dom.querySelector(".is-cell-on")).toBeNull()
    expect(v.dom.querySelector(".vp-table-wrap.is-media-on")).toBeNull()
  }
})

it("scrolls faster toward either edge of the editor and stops in the middle", () => {
  expect(edgeSpeed(180, 100, 600)).toBe(0)
  expect(edgeSpeed(500, 100, 600)).toBe(0)
  expect(edgeSpeed(120, 100, 600)).toBeLessThan(edgeSpeed(140, 100, 600))
  expect(edgeSpeed(580, 100, 600)).toBeGreaterThan(edgeSpeed(560, 100, 600))
  expect(edgeSpeed(90, 100, 600)).toBe(-1200)
  expect(edgeSpeed(620, 100, 600)).toBe(1200)
  expect(edgeSpeed(150, 100, 200)).toBe(0)
})
