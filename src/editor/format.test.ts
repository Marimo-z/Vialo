/** @vitest-environment jsdom */
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { afterEach, describe, expect, it } from "vitest"
import { activeMarks, clearHeading, clearInlineMarks, currentHeadingLevel } from "./format"
import { editorExtensions } from "./setup"

let view: EditorView | null = null

afterEach(() => {
  view?.destroy()
  view = null
  document.body.innerHTML = ""
})

function mount(doc: string, selection?: { anchor: number; head?: number }) {
  const parent = document.createElement("div")
  document.body.append(parent)
  view = new EditorView({
    parent,
    state: EditorState.create({
      doc,
      extensions: editorExtensions(EditorView.updateListener.of(() => undefined)),
      selection: selection ?? { anchor: 0 },
    }),
  })
  return view
}

describe("format helpers", () => {
  it("reports heading level from the caret line", () => {
    const editor = mount("## Title\n\nbody", { anchor: 3 })
    expect(currentHeadingLevel(editor)).toBe(2)
    expect(activeMarks(editor).heading).toBe(2)
  })

  it("clears heading markers back to a paragraph", () => {
    const editor = mount("### Title", { anchor: 4 })
    expect(clearHeading(editor)).toBe(true)
    expect(editor.state.doc.toString()).toBe("Title")
  })

  it("strips selected inline wrappers", () => {
    const editor = mount("say **bold** now", { anchor: 4, head: 12 })
    expect(clearInlineMarks(editor)).toBe(true)
    expect(editor.state.doc.toString()).toBe("say bold now")
  })

  it("detects emphasis around the caret", () => {
    const editor = mount("**bold**", { anchor: 4 })
    expect(activeMarks(editor).bold).toBe(true)
  })
})
