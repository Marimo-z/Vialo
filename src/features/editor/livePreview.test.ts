/** @vitest-environment jsdom */
import { undo, redo } from "@codemirror/commands"
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { afterEach, describe, expect, it, vi } from "vitest"
import { resolveCodeLanguage } from "./codeHighlight"
import { editorBridge } from "./bridge"
import { api } from "../../shared/api"
import { htmlEditField } from "./htmlEdit"
import { deleteTable, setCellValue, positionForTableCell, findTableAt, parseTableSource, serializeTable, tableEditField } from "./tableOps"
import { commitPendingTable, previewOptionsFacet } from "./livePreview"
import { editorExtensions, modeEffects, previewOptionsCompartment } from "./setup"

let view: EditorView | null = null

afterEach(() => {
  view?.destroy()
  view = null
  document.body.innerHTML = ""
})

function mount(doc: string, noteDir = "") {
  const parent = document.createElement("div")
  document.body.append(parent)
  view = new EditorView({
    parent,
    state: EditorState.create({
      doc,
      extensions: editorExtensions(EditorView.updateListener.of(() => undefined), doc, false, noteDir),
    }),
  })
  return view
}

function press(editor: EditorView, key: string) {
  editor.contentDOM.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }))
}

describe("live preview", () => {
  it("uses the initial document directory before requesting table images", async () => {
    const src = vi.spyOn(api, "imageSrc").mockImplementation(path => path.replaceAll("\\", "/"))
    try {
      const editor = mount("| A | B |\n|---|---|\n| ![test](site/first.png) | ok |", "C:/first-open")
      const image = editor.dom.querySelector("td img")!
      await vi.waitFor(() => expect(image.getAttribute("src")).toBe("C:/first-open/site/first.png"))
      expect(src.mock.calls.every(([path]) => path.replaceAll("\\", "/").startsWith("C:/first-open/"))).toBe(true)
    } finally {
      src.mockRestore()
    }
  })

  it("resolves every table image when the note directory arrives without a click", async () => {
    const src = vi.spyOn(api, "imageSrc").mockImplementation(path => "asset://localhost/" + path.replaceAll("\\", "/"))
    try {
      const cells = ["atlas", "bar", "menu", "favorites", "home"]
      const row = cells.map(name => `<picture><img src="site/${name}.png" width="175"></picture>`)
      const doc = "| A | B | C | D | E |\n|---|---|---|---|---|\n| " + row.join(" | ") + " |"
      const editor = mount(doc)
      const urls = () => Array.from(editor.dom.querySelectorAll(".vp-table-wrap td img"), img => img.getAttribute("src"))
      for (const dir of ["C:/table-first", "C:/table-moved"]) {
        editor.dispatch({ effects: modeEffects(false, dir) })
        await vi.waitFor(() => expect(urls()).toEqual(cells.map(name => "asset://localhost/" + dir + "/site/" + name + ".png")))
      }
      expect(editor.state.doc.toString()).toBe(doc)
    } finally {
      src.mockRestore()
    }
  })

  it("renders themed table pictures and falls back without rewriting the source", async () => {
    const raw = '<picture><source media="(prefers-color-scheme: dark)" srcset="site/dark.png"><img alt="图鉴" src="site/light.png" width="175" onerror="bad()"></picture>'
    const doc = "| 图鉴 | 图片 |\n| :---: | --- |\n| " + raw + " | ![icon](icon.png) |\n\nend"
    const root = document.documentElement
    const previous = root.dataset.theme
    try {
      root.dataset.theme = "light"
      const editor = mount(doc)
      const image = () => editor.dom.querySelector<HTMLImageElement>(".vp-table-wrap td img")!
      await vi.waitFor(() => expect(image()?.getAttribute("src")).toContain("light.png"))
      expect(image().alt).toBe("图鉴")
      expect(image().width).toBe(175)
      expect(image().hasAttribute("onerror")).toBe(false)
      expect(editor.dom.querySelectorAll(".vp-table-wrap td img")).toHaveLength(2)
      root.dataset.theme = "dark"
      await vi.waitFor(() => expect(image().getAttribute("src")).toContain("dark.png"))
      image().dispatchEvent(new Event("error"))
      await vi.waitFor(() => expect(image().getAttribute("src")).toContain("light.png"))
      editor.dispatch({ selection: { anchor: doc.indexOf("<picture>") } })
      press(editor, "Enter")
      const editing = editor.dom.querySelector("td.is-editing")!
      expect(editing.textContent).toBe(raw)
      root.dataset.theme = "light"
      await Promise.resolve()
      expect(editing.textContent).toBe(raw)
      editing.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))
      await vi.waitFor(() => expect(image()?.getAttribute("src")).toContain("light.png"))
      expect(editor.state.doc.toString()).toBe(doc)
    } finally {
      if (previous === undefined) delete root.dataset.theme
      else root.dataset.theme = previous
    }
  })
  it.each(["正文", "## 标题", "> 引用", "- [ ] task", "---", "~~~js\nfoo\n~~~", "| A |\n| --- |\n| x |"])(
    "moves to one reusable trailing line after %s", doc => {
      const editor = mount(doc)
      const end = doc.startsWith("~~~") ? doc.indexOf("foo") + 3 : doc.length
      editor.dispatch({ selection: { anchor: end } })
      press(editor, "ArrowDown")
      press(editor, "ArrowDown")
      expect(editor.state.sliceDoc()).toBe(doc + "\n\n")
      expect(editor.state.selection.main.head).toBe(doc.length + 2)
      press(editor, "ArrowUp")
      expect(editor.state.selection.main.head).toBe(end)
      press(editor, "ArrowDown")
      expect(editor.state.selection.main.head).toBe(doc.length + 2)
      undo(editor)
      expect(editor.state.sliceDoc()).toBe(doc)
      redo(editor)
      expect(editor.state.sliceDoc()).toBe(doc + "\n\n")
    })

  it.each(["text\n", "text\n\n"])("uses the last empty line of %s without modifying it", doc => {
    const editor = mount(doc)
    editor.dispatch({ selection: { anchor: 4 } })
    press(editor, "ArrowDown")
    expect(editor.state.selection.main.head).toBe(doc.length)
    expect(editor.state.sliceDoc()).toBe(doc)
  })

  it.each(["## Title", "> quote", "- item", "~~~js\nfoo\n~~~", "| A |\n| --- |\n| x |"])(
    "does not merge a following paragraph into %s on Backspace", block => {
      const doc = block + "\n\nend"
      const editor = mount(doc)
      editor.dispatch({ selection: { anchor: block.length + 2 } })
      press(editor, "Backspace")
      expect(editor.state.sliceDoc()).toBe(doc)
      expect(editor.state.selection.main.head).toBeLessThanOrEqual(block.length)
    })

  it.each([["Backspace", 6], ["Delete", 9]] as const)("protects code fences on %s", (key, anchor) => {
    const doc = "~~~js\nfoo\n~~~"
    const editor = mount(doc)
    editor.dispatch({ selection: { anchor } })
    press(editor, key)
    expect(editor.state.sliceDoc()).toBe(doc)
  })

  it.each(["\n", "\n\n"])("returns to the code body across %j without exposing its fence", gap => {
    const doc = "~~~js\nfoo\n~~~" + gap + "end"
    const editor = mount(doc)
    editor.dispatch({ selection: { anchor: doc.length - 3 } })
    press(editor, "Backspace")
    expect(editor.state.sliceDoc()).toBe(doc)
    expect(editor.state.selection.main.head).toBe(9)
  })

  it("preserves an immediately following heading on Delete", () => {
    const editor = mount("intro\n## Title")
    editor.dispatch({ selection: { anchor: 5 } })
    press(editor, "Delete")
    expect(editor.state.sliceDoc()).toBe("intro\n## Title")
    expect(editor.state.selection.main.head).toBe(9)
  })

  it("edits and clears a selected table cell without splitting the row", () => {
    const doc = "| A | B |\n| --- | --- |\n| x | y |"
    const editor = mount(doc)
    editor.dispatch({ selection: { anchor: doc.indexOf("x") } })
    press(editor, "Delete")
    expect(findTableAt(editor.state, 0)?.rows).toEqual([["", "y"]])
    undo(editor)
    expect(editor.state.sliceDoc()).toBe(doc)
    press(editor, "Enter")
    expect(editor.contentDOM.querySelector("td.is-editing")).not.toBeNull()
    expect(editor.state.sliceDoc()).toBe(doc)
  })

  it("targets the right-clicked cell without entering edit mode", () => {
    const editor = mount("intro\n\n| A | B |\n| --- | --- |\n| a | b |")
    const show = vi.spyOn(editorBridge, "onContextMenu").mockImplementation(() => undefined)
    try {
      const cell = editor.dom.querySelector<HTMLTableCellElement>("td:last-child")!
      for (const type of ["mousedown", "contextmenu"]) {
        cell.dispatchEvent(new MouseEvent(type, { button: 2, bubbles: true, cancelable: true }))
      }
      expect(show).toHaveBeenCalledWith(expect.objectContaining({ table: true }))
      expect(editor.state.field(tableEditField)).toBeNull()
      expect(findTableAt(editor.state.doc, editor.state.selection.main.head)).toMatchObject({ row: 1, col: 1 })
    } finally {
      show.mockRestore()
    }
  })

  it.each(["---", "***", "___", "---  "])("keeps the end of %s editable until leaving the line", marker => {
    const editor = mount("intro\n\n")
    for (const char of marker) {
      const from = editor.state.doc.length
      editor.dispatch({ changes: { from, insert: char }, selection: { anchor: from + 1 } })
    }
    const end = editor.state.doc.length
    expect(editor.dom.querySelector(".vp-hr")).toBeNull()
    editor.dispatch({ changes: { from: end, insert: "\n" }, selection: { anchor: end + 1 } })
    expect(editor.dom.querySelector(".vp-hr")).toBeTruthy()
    expect(editor.contentDOM.lastElementChild?.classList.contains("cm-line")).toBe(true)
    editor.dispatch({ selection: { anchor: end } })
    expect(editor.dom.querySelector(".vp-hr")).toBeNull()
    editor.dispatch({ changes: { from: end - 1, to: end } })
    expect(editor.state.doc.toString()).toBe("intro\n\n" + marker.slice(0,-1) + "\n")
  })

  it.each(["*", "_"])("turns paired %s emphasis into a literal rule on the third keystroke", marker => {
    const editor = mount("")
    for (let n = 0; n < 3; n++) {
      const pos = editor.state.selection.main.head
      const insert = () => editor.state.update({ changes: { from: pos, insert: marker }, selection: { anchor: pos + 1 } })
      const handled = editor.state.facet(EditorView.inputHandler).some(handle => handle(editor, pos, pos, marker, insert))
      if (!handled) editor.dispatch(insert())
    }
    expect(editor.state.doc.toString()).toBe(marker.repeat(3))
    expect(editor.state.selection.main.head).toBe(3)
    expect(editor.dom.querySelector(".vp-hr")).toBeNull()
  })

  it("does not draw an HTML card for the end of a details wrapper", () => {
    const source = "<details>\n<summary>项目结构</summary>\n\n| A | B |\n| --- | --- |\n| x | y |\n\n</details>\n\n## 参与贡献"
    const editor = mount(source)
    expect(editor.dom.querySelectorAll(".vp-html")).toHaveLength(1)
    expect(editor.contentDOM.textContent).not.toContain("</details>")
    expect(editor.state.doc.toString()).toBe(source)
  })

  it.each(["</details>", "</div>"])("keeps input out of %s after a table", closing => {
    const table = "| A | B |\n| --- | --- |\n| x | y |"
    const doc = table + "\n\n" + closing + "\n\n## Title"
    const editor = mount(doc)
    editor.dispatch({ selection: { anchor: doc.indexOf(closing) + closing.length } })
    editor.dispatch(editor.state.replaceSelection("q"), { userEvent: "input.type" })
    expect(editor.state.doc.toString()).toBe(table + "\n\n" + closing + "\n\nq\n## Title")
    expect(editor.dom.querySelector(".vp-html")).toBeNull()
    expect(editor.contentDOM.textContent).toContain("q")
    undo(editor)
    expect(editor.state.doc.toString()).toBe(doc)
  })

  it("redirects a restored cursor inside a hidden tag without changing the tag", () => {
    const editor = mount("")
    const doc = "intro\n\n</details>\n\n## Title"
    editor.dispatch({ changes: { from: 0, insert: doc }, selection: { anchor: doc.indexOf("details") + 2 } })
    editor.dispatch(editor.state.replaceSelection("正文"), { userEvent: "input.type" })
    expect(editor.state.doc.toString()).toBe("intro\n\n</details>\n\n正文\n## Title")
  })

  it("allows input at the end of a note ending in a wrapper", () => {
    const doc = "intro\n\n</details>"
    const editor = mount(doc)
    editor.dispatch({ selection: { anchor: doc.length } })
    editor.dispatch(editor.state.replaceSelection("q"), { userEvent: "input.type" })
    expect(editor.state.doc.toString()).toBe(doc + "\n\nq")
  })

  it("keeps a table separator when typing immediately below the last row", () => {
    const table = "| A | B |\n| --- | --- |\n| x | y |"
    const editor = mount(table + "\n\nnext")
    editor.dispatch({ selection: { anchor: table.length + 1 } })
    editor.dispatch(editor.state.replaceSelection("正文"), { userEvent: "input.type" })
    expect(editor.state.doc.toString()).toBe(table + "\n\n正文\nnext")
    expect(editor.dom.querySelectorAll("tbody tr")).toHaveLength(1)
  })

  it("keeps existing text after a closing tag editable without an HTML card", () => {
    const editor = mount("intro\n\n</details>q\n\n## Title")
    expect(editor.dom.querySelector(".vp-html")).toBeNull()
    expect(editor.contentDOM.textContent).toContain("q")
  })

  it.each(["![logo](pic.png)", "| A | B |\n| --- | --- |\n| x | y |"])("protects %s against a single backspace", source => {
    const doc = "intro\n\n" + source + "\n"
    const editor = mount(doc)
    editor.dispatch({ selection: { anchor: doc.length } })
    editor.contentDOM.dispatchEvent(new KeyboardEvent("keydown", { key: "Backspace", bubbles: true }))
    expect(editor.state.doc.toString()).toBe(doc)
    expect(editor.state.selection.main.from).toBe(7)
    expect(editor.state.selection.main.to).toBe(doc.length - 1)
  })

  it("adds a row on final Tab and preserves pipes, spaces and undo", async () => {
    const doc = "| A | B |\n| --- | --- |\n| x | y |\n"
    const editor = mount(doc)
    const cell = editor.dom.querySelector<HTMLTableCellElement>("td:last-child")!
    cell.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }))
    cell.textContent = "a|b  c"
    cell.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }))
    await Promise.resolve()
    expect(parseTableSource(editor.state.doc.toString())?.rows).toEqual([["x", "a\\|b  c"], ["", ""]])
    undo(editor)
    expect(editor.state.doc.toString()).toBe(doc)
  })

  it("returns from the last blank line to an editable rule with ArrowUp", () => {
    const editor = mount("intro\n\n---\n")
    editor.dispatch({ selection: { anchor: editor.state.doc.length } })
    editor.contentDOM.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }))
    expect(editor.state.selection.main.head).toBe(editor.state.doc.length - 1)
    expect(editor.dom.querySelector(".vp-hr")).toBeNull()
  })

  it("waits for composition before capturing a cell", async () => {
    const editor = mount(serializeTable(["名称", "单位"], [], [["收入", "元"]]))
    const cell = editor.dom.querySelector<HTMLTableCellElement>("td:last-child")!
    cell.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }))
    cell.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }))
    cell.textContent = "wan"
    const pending = commitPendingTable(editor)
    expect(editor.state.doc.toString()).not.toContain("wan")
    cell.textContent = "万元"
    cell.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true }))
    await pending
    expect(editor.state.doc.toString()).toContain("万元")
  })

  it("commits a pending cell before saving without blur and undoes it once", () => {
    const editor = mount(serializeTable(["名称", "单位"], [], [["收入", "元"]]))
    const cell = editor.dom.querySelector<HTMLTableCellElement>("td:last-child")!
    cell.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }))
    cell.textContent = "万元"
    commitPendingTable(editor)
    expect(editor.state.doc.toString()).toContain("万元")
    undo(editor)
    expect(editor.state.doc.toString()).not.toContain("万元")
  })

  it("renders document properties without losing custom metadata or changing the source", () => {
    const source = "---\ntitle: Sample\ndate: 2026-11-12\ntags: [one, two]\nauthor: Ada\n---\n\nBody"
    const editor = mount(source)
    editor.dispatch({ selection: { anchor: source.length } })
    expect(editor.dom.querySelector(".vp-fm-title")?.textContent).toBe("Sample")
    expect(editor.dom.querySelectorAll(".vp-fm-tag")).toHaveLength(2)
    expect(editor.dom.querySelector(".vp-fm-extra")?.textContent).toBe("author: Ada")
    editor.dispatch({ selection: { anchor: 5 } })
    expect(editor.dom.querySelector(".vp-frontmatter")).toBeNull()
    expect(editor.state.doc.toString()).toBe(source)
  })

  it("keeps tasks and tables aligned after edits in preceding prose", () => {
    const editor = mount("Hello\n\n- [ ] pending\n\n| A | B |\n| --- | --- |\n| a | b |")
    editor.dispatch({ changes: { from: 0, insert: "New " }, selection: { anchor: 4 } })
    editor.dispatch({ changes: { from: 1, to: 3 }, selection: { anchor: 1 } })
    const text = editor.state.doc.toString()
    expect(editor.dom.querySelector<HTMLElement>("[data-table-from]")?.dataset.tableFrom).toBe(String(text.indexOf("|")))
    editor.dom.querySelector<HTMLInputElement>(".vp-task")!.click()
    expect(editor.state.doc.toString()).toBe(text.replace("[ ]", "[x]"))
  })

  it("renders a live nested TOC, refreshes edited headings and jumps to a duplicate", () => {
    const doc = "[TOC]\n\n# 安装\n### 安装\n\n```md\n[TOC]\n# 围栏\n```\n"
    const editor = mount(doc)
    const list = () => [...editor.dom.querySelectorAll<HTMLAnchorElement>(".vp-toc a")]
    expect(editor.dom.querySelectorAll(".vp-toc")).toHaveLength(1)
    expect(list().map((a) => a.hash)).toEqual(["#" + encodeURIComponent("安装"), "#" + encodeURIComponent("安装-1")])
    expect(editor.dom.querySelector(".vp-toc li ul a")?.textContent).toBe("安装")
    list()[1].click()
    expect(editor.state.selection.main.head).toBe(doc.indexOf("### 安装"))
    editor.dispatch({ changes: { from: doc.indexOf("### 安装") + 4, to: doc.indexOf("### 安装") + 6, insert: "配置" } })
    expect(list().map((a) => a.textContent)).toEqual(["安装", "配置"])
    editor.dispatch({ selection: { anchor: 2 } })
    expect(editor.dom.querySelector(".vp-toc")).toBeNull()
    expect(editor.dom.textContent).toContain("[TOC]")
  })

  it("resolves TOC offsets after incremental edits above the destination", () => {
    const editor = mount("[TOC]\n\n普通段落\n\n## 结尾")
    editor.dispatch({ selection: { anchor: 9 } })
    editor.dispatch(editor.state.replaceSelection("新内容"))
    editor.dom.querySelector<HTMLAnchorElement>(".vp-toc a")!.click()
    expect(editor.state.selection.main.head).toBe(editor.state.doc.line(5).from)
  })

  it("moves the active line across prose and rebuilds when structure changes", () => {
    const editor = mount("普通段落\n\n下一行\n\n## 标题")
    editor.dispatch({ selection: { anchor: 7 } })
    expect([...editor.dom.querySelectorAll(".vp-active")].map(node => node.textContent)).toEqual(["下一行"])
    editor.dispatch(editor.state.replaceSelection("一段"))
    expect(editor.dom.querySelector(".vp-active")?.textContent).toBe("下一段一行")
    editor.dispatch({ changes: { from: 6, insert: "### " }, selection: { anchor: 10 } })
    expect(editor.dom.querySelector(".vp-h3")?.textContent).toBe("下一段一行")
    expect(editor.dom.querySelector(".vp-h2")?.textContent).toBe("标题")
  })

  it("routes an ordinary click on rendered note fragments without opening a browser URL", () => {
    const editor = mount("正文\n\n[页内](#安装) 和 [跨页](指南.md#安装)\n\n## 安装")
    const open = vi.spyOn(editorBridge, "onLink").mockImplementation(() => undefined)
    try {
      for (const link of editor.dom.querySelectorAll<HTMLAnchorElement>("a[data-note-link]")) link.click()
      expect(open.mock.calls).toEqual([["#安装"], ["指南.md#安装"]])
    } finally { open.mockRestore() }
  })

  it("marks list and quote lines for reading chrome", () => {
    const editor = mount("- alpha\n  - nested\n\n> quote line\n\n## Section\n\nbody\n")
    editor.dispatch({ selection: { anchor: editor.state.doc.length } })
    expect(editor.dom.querySelector(".cm-line.vp-list")).toBeTruthy()
    expect(editor.dom.querySelector(".cm-line.vp-list-d1")).toBeTruthy()
    expect(editor.dom.querySelector(".cm-line.vp-quote")).toBeTruthy()
    expect(editor.dom.querySelector(".cm-line.vp-before-heading")).toBeTruthy()
    expect(editor.dom.querySelector(".cm-line.vp-h2 .vp-heading-face")?.textContent).toContain("Section")
  })

  it("shares heading gaps without adding source lines or spacing above the first heading", () => {
    const doc = "# Title\n## Next\n\n### Child\nBody\n\n\nLast\n----\n\nEnd"
    const editor = mount(doc)
    editor.dispatch({ selection: { anchor: doc.length } })
    const content = editor.contentDOM
    expect(content.firstElementChild?.classList.contains("vp-h1")).toBe(true)
    expect(content.querySelectorAll(".vp-heading-gap")).toHaveLength(2)
    expect(content.querySelector(".vp-heading-gap.vp-after-h1.vp-before-h2")).toBeTruthy()
    expect(content.querySelector(".cm-line.vp-after-h2.vp-before-h3")).toBeTruthy()
    expect(content.querySelector(".vp-h2 + .cm-line.vp-after-h2 + .cm-line:last-child")?.textContent).toBe("End")
    expect(editor.state.doc.toString()).toBe(doc)
  })

  it("keeps alert titles rendered in read-only even when the caret sits on the marker", () => {
    const editor = mount("> [!NOTE]\n> body\n")
    editor.dispatch({
      effects: modeEffects(false, "", false, undefined, true, true, true),
      selection: { anchor: 3 },
    })
    expect(editor.dom.querySelector(".vp-alert-title")).toBeTruthy()
    expect(editor.dom.querySelector(".vp-alert-title")?.textContent).toContain("Note")
    expect(editor.dom.querySelector(".vp-link")).toBeNull()
    expect(editor.dom.textContent).not.toContain("[!NOTE]")
  })

  it("keeps inline marks, links, and headings rendered in read-only under the caret", () => {
    const doc = "see **bold** and *italics* plus [jump](#title)\n\n# Title\n"
    const editor = mount(doc)
    editor.dispatch({
      effects: modeEffects(false, "", false, undefined, true, true, true),
      selection: { anchor: doc.indexOf("bold") },
    })
    expect(editor.dom.querySelector(".vp-strong")).toBeTruthy()
    expect(editor.dom.textContent).not.toContain("**")
    expect(editor.dom.querySelector(".vp-syntax")).toBeNull()

    editor.dispatch({ selection: { anchor: doc.indexOf("italics") } })
    expect(editor.dom.querySelector(".vp-em")).toBeTruthy()
    expect(editor.dom.textContent).not.toMatch(/\*italics\*/)

    editor.dispatch({ selection: { anchor: doc.indexOf("jump") } })
    expect(editor.dom.querySelector(".vp-link")).toBeTruthy()
    expect(editor.dom.textContent).not.toContain("](")
    expect(editor.dom.textContent).not.toContain("[jump]")

    editor.dispatch({ selection: { anchor: doc.indexOf("Title") } })
    expect(editor.dom.querySelector(".vp-heading-face")).toBeTruthy()
    expect(editor.dom.textContent).not.toContain("#")
  })

  it.each(["select.pointer", "select"])("keeps the caret after an image closing parenthesis editable (%s)", userEvent => {
    const image = "![六套内置主题](docs/screenshots/logo-theme.png)"
    const editor = mount(image + "\nnext")
    const figure = () => editor.dom.querySelector(".vp-figure")
    expect(figure()).toBeTruthy()
    editor.dispatch({ selection: { anchor: image.length - 1 } })
    expect(figure()).toBeNull()
    editor.dispatch({ selection: { anchor: image.length }, userEvent })
    expect(figure()).toBeNull()
    expect(editor.dom.textContent).toContain(image)
    editor.dispatch(editor.state.replaceSelection("!"))
    expect(editor.state.doc.line(1).text).toBe(image + "!")
    expect(figure()).toBeTruthy()
  })

  it("keeps images rendered in read-only when the caret sits on them", () => {
    const doc = "before\n\n![shot](pic.png)\n\nafter\n"
    const editor = mount(doc)
    editor.dispatch({
      effects: modeEffects(false, "", false, undefined, true, true, true),
      selection: { anchor: doc.indexOf("shot") },
    })
    expect(editor.dom.querySelector(".vp-figure")).toBeTruthy()
    expect(editor.dom.textContent).not.toContain("![")
    expect(editor.dom.textContent).not.toContain("](")
  })

  it("keeps list markers rendered in read-only when the caret sits on them", () => {
    const editor = mount("- alpha\n1. beta\n")
    editor.dispatch({
      effects: modeEffects(false, "", false, undefined, true, true, true),
      selection: { anchor: 0 },
    })
    expect(editor.dom.querySelector(".vp-bullet")).toBeTruthy()
    expect(editor.dom.querySelector(".vp-bullet-source")).toBeNull()
    editor.dispatch({ selection: { anchor: editor.state.doc.toString().indexOf("1.") } })
    expect(editor.dom.querySelector(".vp-number")).toBeTruthy()
    expect(editor.dom.querySelector(".vp-number-source")).toBeNull()
  })

  it("uses one hanging indent per list level and reveals the source prefix for editing", () => {
    const source = "1. first\n   - nested\n2. second\n"
    const editor = mount(source)
    editor.dispatch({ selection: { anchor: source.length } })
    expect(editor.dom.querySelectorAll(".vp-hang-number")).toHaveLength(2)
    const nested = editor.dom.querySelector(".vp-list-d1.vp-hang-bullet")
    expect(nested?.textContent).toBe("•nested")
    editor.dispatch({ selection: { anchor: source.indexOf("   ") + 1 } })
    expect(editor.dom.querySelector(".vp-list-d1")?.textContent).toBe("   - nested")
    expect(editor.state.doc.toString()).toBe(source)
  })

  it("reserves width for long numbers and tasks without duplicating source whitespace", () => {
    const source = "100.   长编号\n       - [ ]  待办\n\n"
    const editor = mount(source)
    editor.dispatch({ selection: { anchor: source.length } })
    const number = editor.dom.querySelector<HTMLElement>(".vp-hang-number")!
    expect(number.style.getPropertyValue("--number-width")).toBe("3ch")
    expect(number.textContent).toBe("100.长编号")
    expect(editor.dom.querySelector(".vp-list-task")?.textContent).toBe("•待办")
    expect(editor.state.doc.toString()).toBe(source)
  })

  it("renders ordered list markers as compact number widgets", () => {
    const editor = mount("1. first\n2. second\n\n")
    editor.dispatch({ selection: { anchor: editor.state.doc.length } })
    const numbers = [...editor.dom.querySelectorAll(".vp-number")].map((node) => node.textContent)
    expect(numbers).toEqual(["1.", "2."])
    expect(editor.dom.querySelectorAll(".cm-line.vp-list-ol")).toHaveLength(2)
  })

  it("keeps ordered list mark styling when the caret sits on the number", () => {
    const editor = mount("1. first\n2. second\n")
    editor.dispatch({ selection: { anchor: 0 } })
    expect(editor.dom.querySelector(".vp-number-source")).toBeTruthy()
    expect(editor.dom.textContent).toContain("1.")
    expect(editor.dom.querySelectorAll(".vp-number").length).toBeGreaterThanOrEqual(1)
  })

  it("styles a revealed quote mark without dropping the quote line class", () => {
    const editor = mount("> quoted\n")
    editor.dispatch({ selection: { anchor: 0 } })
    expect(editor.dom.querySelector(".cm-line.vp-quote")).toBeTruthy()
    expect(editor.dom.querySelector(".vp-quote-mark")).toBeTruthy()
    expect(editor.dom.textContent).toContain(">")
  })

  it("expands vp-active across a fenced code block for focus-mode brightness", () => {
    const editor = mount("intro\n\n```js\nconst a = 1\nconst b = 2\n```\n\nafter\n")
    const body = editor.state.doc.toString().indexOf("const b")
    editor.dispatch({ selection: { anchor: body } })
    const activeCode = [...editor.dom.querySelectorAll(".cm-line.vp-code-line.vp-active")]
    expect(activeCode.length).toBeGreaterThanOrEqual(2)
  })

  it("tags mermaid and HTML media widgets with source ranges", () => {
    const editor = mount("before\n\n```mermaid\ngraph TD\nA-->B\n```\n\n<div>hi</div>\n\n")
    editor.dispatch({ selection: { anchor: editor.state.doc.length } })
    const mermaid = editor.dom.querySelector(".vp-mermaid") as HTMLElement | null
    expect(mermaid).toBeTruthy()
    expect(Number(mermaid?.dataset.mediaFrom ?? -1)).toBeGreaterThan(0)
    expect(Number(mermaid?.dataset.mediaTo ?? -1)).toBeGreaterThan(Number(mermaid?.dataset.mediaFrom ?? 0))
    const html = editor.dom.querySelector(".vp-html[data-media-from]") as HTMLElement | null
    expect(html).toBeTruthy()
    editor.dispatch({ selection: { anchor: Number(html!.dataset.mediaFrom) } })
    // HTML stays rendered until click-to-edit; caret on the block lights media focus.
    const lit = editor.dom.querySelector(".vp-html.is-media-on")
    expect(lit).toBeTruthy()
  })

  it("styles a heading, emphasis, task, and table without throwing", () => {
    const editor = mount("# Title\n\n**bold** text\n\n- [ ] task\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\n")
    editor.dispatch({ selection: { anchor: editor.state.doc.length } })
    expect(editor.dom.querySelector(".vp-h1")).toBeTruthy()
    expect(editor.dom.querySelector(".vp-strong")).toBeTruthy()
    expect(editor.dom.querySelector(".vp-task")).toBeTruthy()
    expect(editor.dom.querySelector(".vp-table-wrap")).toBeTruthy()
    expect(editor.dom.textContent).not.toContain("# Title")
  })

  it("reveals a mark only when the caret intersects it", () => {
    const editor = mount("hello **bold** tail")
    editor.dispatch({ selection: { anchor: 0 } })
    expect(editor.dom.textContent).not.toContain("**")
    const inside = editor.state.doc.toString().indexOf("**") + 2
    editor.dispatch({ selection: { anchor: inside } })
    expect(editor.dom.textContent).toContain("**")
    editor.dispatch({ selection: { anchor: editor.state.doc.length } })
    expect(editor.dom.textContent).not.toContain("**")
  })

  it.each([1, 2, 6])("shows a new h%i prefix until leaving the line", (level) => {
    const editor = mount("\n正文")
    const type = (text: string) => editor.dispatch(editor.state.replaceSelection(text))
    const prefix = "#".repeat(level)
    for (const char of prefix + " ") {
      type(char)
      expect(editor.dom.querySelector(".vp-h1")).toBeNull()
      expect(editor.contentDOM.querySelector(".cm-line")?.textContent).toBe(editor.state.doc.line(1).text)
    }
    type("测试")
    const heading = () => editor.dom.querySelector(".vp-h" + level)
    expect(heading()).toBeNull()
    expect(editor.contentDOM.querySelector(".cm-line")?.textContent).toBe(prefix + " 测试")
    if (level === 1) type("\n")
    else editor.dispatch({ selection: { anchor: editor.state.doc.length } })
    expect(heading()?.textContent).toBe("测试")
    editor.dispatch({ selection: { anchor: editor.state.doc.line(1).to } })
    type("中")
    expect(heading()?.textContent).toBe("测试中")
  })

  it("keeps existing headings rendered across caret and selection changes", () => {
    const editor = mount("### Title\n## Next\n正文")
    for (const anchor of [0, 5, 9]) {
      editor.dispatch({ selection: { anchor } })
      expect(editor.dom.querySelector(".vp-h3.vp-active")?.textContent).toBe("Title")
      expect(editor.dom.querySelector(".vp-h2")?.textContent).toBe("Next")
    }
    editor.dispatch({ selection: { anchor: 4, head: 9 } })
    expect(editor.dom.querySelector(".vp-h3.vp-active")?.textContent).toBe("Title")
    editor.dispatch({ selection: { anchor: editor.state.doc.length } })
    expect(editor.dom.querySelector(".vp-h3.vp-active")).toBeNull()
    expect(editor.dom.querySelector(".vp-h3")?.textContent).toBe("Title")
  })

  it("scales heading text with a face mark so the line box stays clickable", () => {
    const editor = mount("## Why Vialo · 为什么做 Vialo\n\n**中文**  \n同一份\n")
    editor.dispatch({ selection: { anchor: editor.state.doc.length } })
    expect(editor.dom.querySelector(".cm-line.vp-h2 .vp-heading-face")?.textContent).toContain("Why Vialo")
    const para = editor.state.doc.toString().indexOf("同一份")
    editor.dispatch({ selection: { anchor: para + 1 } })
    expect(editor.dom.querySelector(".vp-active")?.textContent).toContain("同一份")
    editor.dispatch({ changes: { from: para, insert: "可" }, selection: { anchor: para + 1 } })
    expect(editor.state.doc.sliceString(para, para + 3)).toBe("可同一")
  })

  it("keeps inline math rendered until the caret enters it", () => {
    const editor = mount("before $x$ after")
    editor.dispatch({ selection: { anchor: 0 } })
    expect(editor.dom.querySelector(".vp-math")).toBeTruthy()
    expect(editor.dom.textContent).not.toContain("$")
    const inside = editor.state.doc.toString().indexOf("$") + 1
    editor.dispatch({ selection: { anchor: inside } })
    expect(editor.dom.querySelector(".vp-math")).toBeFalsy()
    expect(editor.dom.textContent).toContain("$x$")
  })

  it.each([1, 7])("keeps the editing line fixed when dragging from line %i across gaps", start => {
    const editor = mount("## 标题\n\n> 引用\n\n正文\n\n结尾")
    const { doc } = editor.state
    const anchor = doc.line(start).to
    editor.dispatch({ selection: { anchor }, userEvent: "select.pointer" })
    const active = editor.dom.querySelector(".cm-line.vp-active")
    expect(active?.textContent).toContain(start === 1 ? "标题" : "结尾")
    for (const number of [2, 4, 6, 4, 2]) {
      editor.dispatch({ selection: { anchor, head: doc.line(number).from }, userEvent: "select.pointer" })
      expect(editor.dom.querySelector(".cm-line.vp-active")).toBe(active)
      expect(editor.dom.querySelector(".cm-activeLine.vp-active")).toBeNull()
    }
  })

  it("keeps live marks hidden while dragging a range selection", () => {
    const editor = mount("# Title\n\n**bold** text\n\nmore\n")
    const from = editor.state.doc.line(1).from
    const to = editor.state.doc.line(5).to
    editor.dispatch({ selection: { anchor: from, head: to } })
    expect(editor.dom.textContent).not.toContain("# Title")
    expect(editor.dom.textContent).not.toContain("**")
    expect(editor.dom.querySelector(".vp-h1")).toBeTruthy()
  })

  it("keeps distant media widgets when a word selection is elsewhere", () => {
    const editor = mount("![logo](a.png)\n\nhello world here\n\n```mermaid\nflowchart LR\nA-->B\n```\n")
    editor.dispatch({ selection: { anchor: editor.state.doc.length } })
    expect(editor.dom.querySelector(".vp-figure")).toBeTruthy()
    expect(editor.dom.querySelector(".vp-mermaid")).toBeTruthy()
    // Double-click equivalent: select the word "world" far from the widgets.
    const start = editor.state.doc.toString().indexOf("world")
    editor.dispatch({ selection: { anchor: start, head: start + 5 } })
    expect(editor.dom.querySelector(".vp-figure")).toBeTruthy()
    expect(editor.dom.querySelector(".vp-mermaid")).toBeTruthy()
  })

  it("keeps the diagram mounted when a range crosses its source", () => {
    const editor = mount("before\n\n```mermaid\nflowchart LR\nA-->B\n```\n\nafter word\n")
    editor.dispatch({ selection: { anchor: editor.state.doc.length } })
    expect(editor.dom.querySelector(".vp-mermaid")).toBeTruthy()
    const from = editor.state.doc.toString().indexOf("```mermaid")
    const to = editor.state.doc.toString().indexOf("after")
    editor.dispatch({ selection: { anchor: from, head: to } })
    expect(editor.dom.querySelector(".vp-mermaid")).toBeTruthy()
    expect(editor.dom.textContent).not.toContain("```mermaid")
  })

  it("renders math and mermaid fences when inactive", () => {
    const editor = mount("$$E=mc^2$$\n\n```math\nx^2\n```\n\n```mermaid\nflowchart LR\nA-->B\n```\n\n")
    editor.dispatch({ selection: { anchor: editor.state.doc.length } })
    expect(editor.dom.querySelector(".vp-math")).toBeTruthy()
    expect(editor.dom.querySelector(".vp-mermaid")).toBeTruthy()
    expect(editor.dom.textContent).not.toContain("```math")
  })

  it("skips math and mermaid widgets when preview options are off", () => {
    const editor = mount("$$E=mc^2$$\n\n```mermaid\nflowchart LR\nA-->B\n```\n\n")
    editor.dispatch({
      selection: { anchor: editor.state.doc.length },
      effects: previewOptionsCompartment.reconfigure(
        previewOptionsFacet.of({ inlineMath: false, blockMath: false, mermaidDiagrams: false }),
      ),
    })
    expect(editor.dom.querySelector(".vp-math")).toBeFalsy()
    expect(editor.dom.querySelector(".vp-mermaid")).toBeFalsy()
  })

  it("renders raw HTML images as figures", async () => {
    const editor = mount('<p align="center">\n  <img src="logo.svg" alt="Vialo" width="72" />\n</p>\n\n# next\n')
    editor.dispatch({ selection: { anchor: editor.state.doc.length } })
    const image = editor.dom.querySelector(".vp-html img") as HTMLImageElement | null
    expect(image).toBeTruthy()
    // Src is assigned only after resolve — never leave the raw relative path on the node first.
    expect(image?.hasAttribute("src")).toBe(false)
    await vi.waitFor(() => expect(image?.getAttribute("src")).toBe("logo.svg"))
    expect(image?.getAttribute("alt")).toBe("Vialo")
    expect(image?.getAttribute("width")).toBe("72")
    expect(editor.dom.querySelector(".vp-html")).toBeTruthy()
    expect(editor.dom.textContent).not.toContain("<img")
  })

  it("keeps leading HTML rendered when the caret opens at the top of the note", () => {
    const editor = mount('<p align="center">\n  <img src="logo.svg" alt="Vialo" width="96" />\n</p>\n\n# next\n')
    // Default caret is 0 — previously this revealed the first HTML block as source.
    expect(editor.state.selection.main.head).toBe(0)
    expect(editor.dom.querySelector(".vp-html img")).toBeTruthy()
    expect(editor.dom.textContent).not.toContain("<p align")
    expect(editor.dom.textContent).not.toContain("<img")
  })

  it("enters HTML source edit on click and leaves when the caret moves away", () => {
    const editor = mount('<p align="center">\n  <strong>标题</strong>\n</p>\n\n# next\n')
    const preview = editor.dom.querySelector(".vp-html") as HTMLElement | null
    expect(preview).toBeTruthy()
    expect(preview?.hasAttribute("data-tip")).toBe(false)
    expect(preview?.querySelector(".vp-html-badge")?.textContent).toBe("HTML")
    preview?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }))
    expect(editor.dom.querySelector(".vp-html")).toBe(preview)
    preview?.click()
    expect(editor.state.field(htmlEditField)).toEqual({ from: 0, to: expect.any(Number) })
    expect(editor.dom.querySelector(".vp-html")).toBeNull()
    expect(editor.dom.querySelector(".cm-line.vp-html-source")).toBeTruthy()
    expect(editor.dom.textContent).toContain("<strong>标题</strong>")
    editor.dispatch({ selection: { anchor: editor.state.doc.length } })
    expect(editor.state.field(htmlEditField)).toBeNull()
    expect(editor.dom.querySelector(".vp-html")).toBeTruthy()
  })

  it("keeps HTML stable during selection and closes on outside press", () => {
    const editor = mount("<div>hello</div>\n\nnext")
    const preview = editor.dom.querySelector<HTMLElement>(".vp-html")!
    preview.dispatchEvent(new MouseEvent("mousedown", { clientX: 5 }))
    preview.dispatchEvent(new MouseEvent("click", { clientX: 50 }))
    editor.dispatch({ selection: { anchor: 0, head: 8 } })
    expect(editor.dom.querySelector(".vp-html")).toBe(preview)
    preview.click()
    const source = editor.dom.querySelector(".vp-html-source")
    expect(source).toBeTruthy()
    editor.dispatch({ selection: { anchor: 2, head: 9 } })
    expect(editor.dom.querySelector(".vp-html-source")).toBe(source)
    editor.dispatch({ selection: { anchor: 2, head: editor.state.doc.length } })
    expect(editor.state.field(htmlEditField)).toBeTruthy()
    document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }))
    expect(editor.dom.querySelector(".vp-html")).toBeTruthy()
  })

  it("restores HTML preview on focus loss", async () => {
    const editor = mount("<div>hello</div>")
    editor.dom.querySelector<HTMLElement>(".vp-html")!.click()
    editor.contentDOM.blur()
    await vi.waitFor(() => expect(editor.dom.querySelector(".vp-html")).toBeTruthy())
  })

  it.each([
    ["![alt](a.png)", ".vp-figure"],
    ["$x$", ".vp-math"],
    ["$$x$$", ".vp-math-block"],
    ["```mermaid\ngraph TD\nA-->B\n```", ".vp-mermaid"],
    ["```math\nx+y\n```", ".vp-math-block"],
    ["---", ".vp-hr"],
    ["> [!NOTE]\n> body", ".vp-alert-title"],
  ])("keeps %s stable during selection and restores it on Escape", (source, selector) => {
    const editor = mount("before\n\n" + source + "\n\nafter")
    const preview = () => editor.dom.querySelector<HTMLElement>(selector)
    const initial = preview()
    expect(initial).toBeTruthy()
    editor.dispatch({ selection: { anchor: 1, head: editor.state.doc.length } })
    expect(preview()).toBe(initial)
    initial!.click()
    expect(preview()).toBeNull()
    const anchor = editor.state.selection.main.head
    editor.dispatch({ selection: { anchor, head: editor.state.doc.length } })
    expect(preview()).toBeNull()
    editor.contentDOM.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))
    expect(preview()).toBeTruthy()
    preview()!.click()
    expect(preview()).toBeNull()
    document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }))
    expect(preview()).toBeTruthy()
  })

  it("keeps read-only math rendered on click, caret movement and select all", () => {
    const editor = mount("a $x$ b")
    editor.dispatch({ effects: modeEffects(false, "", false, undefined, true, true, true), selection: { anchor: 3 } })
    const math = editor.dom.querySelector<HTMLElement>(".vp-math")!
    math.click()
    editor.dispatch({ selection: { anchor: 0, head: editor.state.doc.length } })
    expect(editor.dom.querySelector(".vp-math")).toBe(math)
  })

  it("compacts only empty separators between HTML blocks and targets clicked text", () => {
    const doc = "<div>first</div>\n\n<p><strong>second</strong></p>\n\nplain"
    const editor = mount(doc)
    expect(editor.dom.querySelectorAll(".vp-html-gap")).toHaveLength(1)
    editor.dom.querySelector<HTMLElement>(".vp-html strong")!.click()
    expect(editor.state.selection.main.head).toBe(doc.indexOf("second"))
    expect(editor.state.doc.toString()).toBe(doc)
  })

  it("preserves HTML editing through composition, undo and redo", async () => {
    const doc = "<div>hello</div>"
    const editor = mount(doc)
    editor.dom.querySelector<HTMLElement>(".vp-html")!.click()
    const line = editor.dom.querySelector(".vp-html-source")
    editor.dispatch({ changes: { from: 5, insert: "中" }, selection: { anchor: 6 }, userEvent: "input.type.compose" })
    expect(editor.dom.querySelector(".vp-html-source")).toBe(line)
    editor.contentDOM.dispatchEvent(new CompositionEvent("compositionend", { data: "中", bubbles: true }))
    await Promise.resolve()
    expect(editor.state.field(htmlEditField)?.to).toBe(doc.length + 1)
    expect(undo(editor)).toBe(true)
    expect(editor.state.doc.toString()).toBe(doc)
    expect(redo(editor)).toBe(true)
    expect(editor.dom.querySelector(".vp-html-source")?.textContent).toContain("中hello")
    editor.dispatch({ changes: { from: doc.length + 1, insert: " " } })
    expect(editor.state.field(htmlEditField)?.to).toBe(doc.length + 2)
  })

  it("renders README-style HTML titles, badge rows, and nav links", async () => {
    const doc = `<p align="center">
  <img src="logo.svg" alt="Vialo" width="96" />
</p>

<h1 align="center">Vialo</h1>

<p align="center">
  <img alt="Platform" src="https://img.shields.io/badge/platform-Windows-2c2c2c" />
  <img alt="Tauri" src="https://img.shields.io/badge/Tauri-2-e0620d" />
</p>

<p align="center">
  <a href="#features">Features</a> ·
  <a href="#stack">Stack</a>
</p>

## Why Vialo
`
    const editor = mount(doc)
    editor.dispatch({ selection: { anchor: editor.state.doc.length } })
    expect(editor.dom.querySelectorAll(".vp-html").length).toBeGreaterThanOrEqual(3)
    expect(editor.dom.querySelectorAll(".vp-html img")).toHaveLength(3)
    expect(editor.dom.querySelector(".vp-html h1")?.textContent).toBe("Vialo")
    expect([...editor.dom.querySelectorAll(".vp-html a")].map((a) => a.getAttribute("href"))).toEqual([
      "#features",
      "#stack",
    ])
    expect(editor.dom.textContent).not.toContain("<p align")
    expect(editor.dom.textContent).not.toContain("<h1")
    expect(editor.dom.querySelector(".vp-h2")).toBeTruthy()
    const badgeRow = [...editor.dom.querySelectorAll(".vp-html")].find((node) => node.querySelectorAll("img").length >= 2)
    const nav = [...editor.dom.querySelectorAll(".vp-html")].find((node) => node.querySelector("a"))
    expect(badgeRow).toBeTruthy()
    expect((badgeRow as HTMLElement).style.whiteSpace).toBe("normal")
    expect((nav as HTMLElement).style.whiteSpace).toBe("normal")
    expect(nav?.textContent?.replace(/\s+/g, " ").trim()).toContain("Features · Stack")
  })

  it("highlights javascript fences by token kind", async () => {
    await resolveCodeLanguage("js")?.load()
    const editor = mount("```js\nfunction greet() {\n  const n = 1\n}\n```\n")
    editor.dispatch({ selection: { anchor: editor.state.doc.length } })
    expect(editor.dom.querySelector(".tok-keyword")).toBeTruthy()
    expect(editor.dom.querySelector(".tok-function")).toBeTruthy()
    expect(editor.dom.querySelector(".tok-number")).toBeTruthy()
  })

  it("styles every body line of an xml fence including the header", async () => {
    await resolveCodeLanguage("xml")?.load()
    const editor = mount(
      "```xml\n<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<project>\n  <modelVersion>4.0.0</modelVersion>\n</project>\n```\n",
    )
    editor.dispatch({ selection: { anchor: editor.state.doc.length } })
    const codeLines = [...editor.dom.querySelectorAll(".cm-line.vp-code-line")]
    expect(codeLines.length).toBeGreaterThanOrEqual(4)
    expect(codeLines[0]?.textContent).toContain("<?xml")
    expect(codeLines[0]?.classList.contains("vp-code-start")).toBe(true)
    expect(editor.dom.textContent).not.toContain("```xml")
  })

  it("edits a table cell without revealing markdown", () => {
    const editor = mount("| A | B |\n| --- | --- |\n| 1 | 2 |\n\n")
    const cell = editor.dom.querySelector(".vp-table-wrap td") as HTMLTableCellElement | null
    expect(cell).toBeTruthy()
    cell?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }))
    expect(editor.state.field(tableEditField)).toEqual({ from: expect.any(Number), row: 1, col: 0 })
    const editing = editor.dom.querySelector(".vp-table-wrap td.is-editing") as HTMLTableCellElement | null
    expect(editing?.getAttribute("contenteditable")).toBe("true")
    expect(editor.dom.textContent).not.toContain("| ---")
    editing!.textContent = "one"
    editing!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))
    expect(parseTableSource(editor.state.doc.toString())?.rows[0]?.[0]).toBe("one")
    expect(editor.dom.querySelector(".vp-table-wrap")).toBeTruthy()
    expect(editor.dom.textContent).not.toContain("| ---")
  })

  it("refreshes equal-length edits in the middle of a table through undo and redo", () => {
    const source = serializeTable(["指标", "单位"], [], Array.from({ length: 8 }, () => ["业务收入", "万元"]))
    const editor = mount(source + "\n\n")
    const cell = () => editor.dom.querySelector<HTMLTableCellElement>('td[data-row="4"][data-col="1"]')!
    cell().dispatchEvent(new MouseEvent("mousedown", { bubbles: true }))
    cell().textContent = "亿元"
    cell().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))
    expect(editor.state.doc.toString()).toContain("亿元")
    expect(cell().textContent).toBe("亿元")
    undo(editor)
    expect(cell().textContent).toBe("万元")
    redo(editor)
    expect(cell().textContent).toBe("亿元")
  })

  it("commits a cell before a click in the document clears its edit state", () => {
    const editor = mount("正文\n\n| A | B |\n| --- | --- |\n| old | value |\n\n")
    const cell = editor.dom.querySelector("td")!
    cell.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }))
    cell.textContent = "新内容"
    editor.dom.querySelector(".cm-line")!.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }))
    editor.dispatch({ selection: { anchor: 0 } })
    expect(editor.state.doc.toString()).toContain("新内容")
    expect(editor.dom.querySelector("td")?.textContent).toBe("新内容")
  })

  it("keeps the same table DOM node when entering cell edit", () => {
    const editor = mount("| A | B |\n| --- | --- |\n| 1 | 2 |\n\n")
    editor.dispatch({ selection: { anchor: editor.state.doc.length } })
    const before = editor.dom.querySelector(".vp-table-wrap")
    expect(before).toBeTruthy()
    const cell = before!.querySelector("td") as HTMLTableCellElement
    const top = editor.scrollDOM.scrollTop
    cell.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }))
    const after = editor.dom.querySelector(".vp-table-wrap")
    expect(after).toBe(before)
    expect(after?.querySelector("td.is-editing")).toBeTruthy()
    expect(Math.abs(editor.scrollDOM.scrollTop - top)).toBeLessThan(2)
  })

  it("renders bold and code markup inside live tables", () => {
    const editor = mount("| 名称 | 说明 |\n| --- | --- |\n| **加粗** | 用 `code` |\n\n")
    editor.dispatch({ selection: { anchor: editor.state.doc.length } })
    expect(editor.dom.querySelector(".vp-table-wrap strong")?.textContent).toBe("加粗")
    expect(editor.dom.querySelector(".vp-table-wrap code")?.textContent).toBe("code")
    expect(editor.dom.textContent).not.toContain("**加粗**")
  })

  it("keeps formatted cells rendered on selection and restores them after switching or cancelling", () => {
    const doc = "| A | B |\n| --- | --- |\n| **中文** | **English** |\n\n"
    const editor = mount(doc)
    editor.dispatch({ selection: { anchor: doc.length } })
    const [left, right] = editor.dom.querySelectorAll<HTMLTableCellElement>(".vp-table-wrap td")
    const click = (cell: HTMLElement) => cell.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }))
    click(left)
    expect(left.querySelector("strong")?.textContent).toBe("中文")
    click(left)
    expect(left.textContent).toBe("**中文**")
    click(right)
    expect(left.querySelector("strong")?.textContent).toBe("中文")
    click(right)
    right.textContent = "discard"
    right.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))
    expect(right.querySelector("strong")?.textContent).toBe("English")
    expect(editor.state.doc.toString()).toBe(doc)
  })

  it("keeps the visual table when the caret is inside it", () => {
    const editor = mount("| Left | Mid | Right |\n| :--- | :---: | ---: |\n| a | b | c |\n\n")
    const inside = editor.state.doc.line(3).from + 2
    editor.dispatch({ selection: { anchor: inside } })
    const wrap = editor.dom.querySelector(".vp-table-wrap") as HTMLElement | null
    expect(wrap).toBeTruthy()
    expect(wrap?.classList.contains("is-active")).toBe(false)
    expect(editor.dom.querySelector(".vp-table-wrap .is-cell-on")).toBeTruthy()
    expect(editor.dom.textContent).not.toContain("| :---")
    const cells = [...editor.dom.querySelectorAll(".vp-table-wrap th, .vp-table-wrap td")] as HTMLElement[]
    expect(cells.map((cell) => cell.style.textAlign)).toEqual(["left", "center", "right", "left", "center", "right"])
  })

  it("anchors the table toolbar to the focused table, not the first one", () => {
    const doc = "| A | B |\n| --- | --- |\n| 1 | 2 |\n\ntext\n\n| C | D |\n| --- | --- |\n| 3 | 4 |\n\n"
    const editor = mount(doc)
    const wraps = [...editor.dom.querySelectorAll(".vp-table-wrap")] as HTMLElement[]
    expect(wraps).toHaveLength(2)
    const firstFrom = wraps[0].dataset.tableFrom
    const secondFrom = wraps[1].dataset.tableFrom
    expect(firstFrom).not.toBe(secondFrom)

    const secondCell = wraps[1].querySelector("td") as HTMLTableCellElement
    secondCell.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }))
    const focused = findTableAt(editor.state.doc, editor.state.selection.main.head)
    expect(focused?.from).toBe(Number(secondFrom))
    expect(focused?.from).not.toBe(Number(firstFrom))
    const matched = editor.dom.querySelector(`.vp-table-wrap[data-table-from="${focused!.from}"]`) as HTMLElement
    expect(matched?.dataset.tableFrom).toBe(secondFrom)
    expect(matched?.textContent).toContain("3")
  })

  it("keeps the visual table while dragging a range selection", () => {
    const editor = mount("before\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\nafter\n")
    editor.dispatch({
      selection: { anchor: 0, head: editor.state.doc.length },
    })
    expect(editor.dom.querySelector(".vp-table-wrap")).toBeTruthy()
    expect(editor.dom.textContent).not.toContain("| ---")
  })
})

it.each([
  ["1. 计划\n\n", "   ", "2. 后续 | 原文"],
  ["- [x] 已确认\n\n", "  ", "- 下一项 | 原文"],
  ["> 引用\n>\n", "> ", "- 外层 | 原文"],
  ["> 1. 计划\n>\n", ">    ", "> 2. 后续 | 原文"],
  ["", "> > ", "正文"],
])("edits a table inside %s%s without absorbing %s", (before, prefix, after) => {
  const body = ["| A | B |", "| :-- | --: |", "| 甲 | 乙 |"].map(line => prefix + line).join("\n")
  const source = before + body + "\n" + after
  const editor = mount(source)
  const from = source.indexOf("| A")
  expect(editor.dom.querySelectorAll("th")).toHaveLength(2)
  expect(editor.dom.querySelector("td:last-child")?.textContent).toBe("乙")
  expect(positionForTableCell(editor.state, from, 1, 1)).toBe(source.indexOf("乙"))
  expect(findTableAt(editor.state, source.indexOf(after))).toBeNull()
  expect(setCellValue(editor, from, 1, 1, "变更", true)).toBe(true)
  const lines = editor.state.doc.toString().slice(before.length).split("\n")
  expect(lines.pop()).toBe(after)
  expect(lines).toHaveLength(4)
  expect(lines.every(line => line.startsWith(prefix + "|"))).toBe(true)
  expect(editor.dom.querySelectorAll("tbody tr")).toHaveLength(2)
  expect(findTableAt(editor.state, editor.state.selection.main.head)?.col).toBe(1)
  deleteTable(editor, findTableAt(editor.state, from)!)
  expect(editor.state.doc.toString()).toBe(before + after)
  undo(editor)
  expect(editor.state.doc.toString()).toContain("变更")
})

it("keeps single-column tables editable and excludes fenced examples", () => {
  const source = "| A |\n| - |\n| x |"
  const editor = mount(source + "\n\n```md\n" + source + "\n```")
  expect(editor.dom.querySelectorAll("td")).toHaveLength(1)
  expect(findTableAt(editor.state, editor.state.doc.toString().lastIndexOf("x"))).toBeNull()
})

it("appends a quoted task table row with Tab and undoes the edit as one step", async () => {
  const source = "> - [ ] 计划\n>\n>   | A | B |\n>   | --- | --- |\n>   | x | y |\n> - 继续"
  const editor = mount(source)
  const cell = editor.dom.querySelector<HTMLTableCellElement>("td:last-child")!
  cell.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }))
  cell.textContent = "甲|乙"
  cell.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }))
  await Promise.resolve()
  expect(editor.state.doc.toString()).toContain("甲\\|乙")
  expect(editor.state.doc.line(6).text).toMatch(/^>   \|/)
  expect(editor.state.doc.line(7).text).toBe("> - 继续")
  expect(editor.dom.querySelector("tbody tr:last-child td:first-child.is-editing")).toBeTruthy()
  undo(editor)
  expect(editor.state.doc.toString()).toBe(source)
})
