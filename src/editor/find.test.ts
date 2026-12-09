/** @vitest-environment jsdom */
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { afterEach, describe, expect, it } from "vitest"
import { setFindHighlightsEffect } from "./find"
import { editorExtensions } from "./setup"

let view: EditorView | null = null

afterEach(() => {
  view?.destroy()
  view = null
  document.body.innerHTML = ""
})

describe("find highlights", () => {
  it("marks every match and distinguishes the active one", () => {
    const parent = document.createElement("div")
    document.body.append(parent)
    view = new EditorView({
      parent,
      state: EditorState.create({
        doc: "alpha beta alpha",
        extensions: editorExtensions(EditorView.updateListener.of(() => undefined)),
      }),
    })
    const doc = view.state.doc.toString()
    const first = doc.indexOf("alpha")
    const second = doc.lastIndexOf("alpha")
    view.dispatch({
      effects: setFindHighlightsEffect.of({
        matches: [
          { from: first, to: first + 5 },
          { from: second, to: second + 5 },
        ],
        active: 1,
      }),
    })
    const marks = [...view.dom.querySelectorAll(".find-match")]
    expect(marks).toHaveLength(2)
    expect(marks.filter((node) => node.classList.contains("find-match-active"))).toHaveLength(1)
    expect(marks[1]?.textContent).toBe("alpha")
    view.dispatch({ effects: setFindHighlightsEffect.of(null) })
    expect(view.dom.querySelector(".find-match")).toBeNull()
  })
})
