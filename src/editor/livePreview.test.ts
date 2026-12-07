/** @vitest-environment jsdom */
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { afterEach, describe, expect, it } from "vitest"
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
  it("styles a heading, emphasis, task, and table without throwing", () => {
    const editor = mount("# Title\n\n**bold** text\n\n- [ ] task\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\n")
    editor.dispatch({ selection: { anchor: editor.state.doc.length } })
    expect(editor.dom.querySelector(".vp-h1")).toBeTruthy()
    expect(editor.dom.querySelector(".vp-strong")).toBeTruthy()
    expect(editor.dom.querySelector(".vp-task")).toBeTruthy()
    expect(editor.dom.querySelector(".vp-table-wrap")).toBeTruthy()
    expect(editor.dom.textContent).not.toContain("# Title")
  })

  it("reveals markers on the active line", () => {
    const editor = mount("# Title\n\n**bold**")
    editor.dispatch({ selection: { anchor: editor.state.doc.line(3).from } })
    expect(editor.dom.textContent).toContain("**")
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
})
