/** @vitest-environment jsdom */
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { afterEach, describe, expect, it, vi } from "vitest"
import { resolveCodeLanguage } from "./codeHighlight"
import { editorBridge } from "./bridge"
import { parseTableSource, tableEditField } from "./tableOps"
import { previewOptionsFacet } from "./livePreview"
import { editorExtensions, previewOptionsCompartment } from "./setup"

let view: EditorView | null = null

afterEach(() => {
  view?.destroy()
  view = null
  document.body.innerHTML = ""
})

function mount(doc: string) {
  const parent = document.createElement("div")
  document.body.append(parent)
  view = new EditorView({
    parent,
    state: EditorState.create({
      doc,
      extensions: editorExtensions(EditorView.updateListener.of(() => undefined)),
    }),
  })
  return view
}

describe("live preview", () => {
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

  it("routes an ordinary click on rendered note fragments without opening a browser URL", () => {
    const editor = mount("正文\n\n[页内](#安装) 和 [跨页](指南.md#安装)\n\n## 安装")
    const open = vi.spyOn(editorBridge, "onLink").mockImplementation(() => undefined)
    try {
      for (const link of editor.dom.querySelectorAll<HTMLAnchorElement>("a[data-note-link]")) link.click()
      expect(open.mock.calls).toEqual([["#安装"], ["指南.md#安装"]])
    } finally { open.mockRestore() }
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

  it("keeps a heading mark hidden when the caret is elsewhere on the line", () => {
    const editor = mount("# Title")
    const title = editor.state.doc.toString().indexOf("T")
    editor.dispatch({ selection: { anchor: title } })
    expect(editor.dom.textContent).not.toContain("#")
    editor.dispatch({ selection: { anchor: 0 } })
    expect(editor.dom.textContent).toContain("#")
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

  it("keeps live marks hidden while dragging a range selection", () => {
    const editor = mount("# Title\n\n**bold** text\n\nmore\n")
    const from = editor.state.doc.line(1).from
    const to = editor.state.doc.line(5).to
    editor.dispatch({ selection: { anchor: from, head: to } })
    expect(editor.dom.textContent).not.toContain("# Title")
    expect(editor.dom.textContent).not.toContain("**")
    expect(editor.dom.querySelector(".vp-h1")).toBeTruthy()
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
    const image = editor.dom.querySelector(".vp-figure img") as HTMLImageElement | null
    expect(image).toBeTruthy()
    await vi.waitFor(() => expect(image?.getAttribute("src")).toBe("logo.svg"))
    expect(image?.width).toBe(72)
    expect(editor.dom.querySelector(".vp-figure.is-center")).toBeTruthy()
    expect(editor.dom.textContent).not.toContain("<img")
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

  it("keeps the visual table while dragging a range selection", () => {
    const editor = mount("before\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\nafter\n")
    editor.dispatch({
      selection: { anchor: 0, head: editor.state.doc.length },
    })
    expect(editor.dom.querySelector(".vp-table-wrap")).toBeTruthy()
    expect(editor.dom.textContent).not.toContain("| ---")
  })
})
