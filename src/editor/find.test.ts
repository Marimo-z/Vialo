/** @vitest-environment jsdom */
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { afterEach, describe, expect, it } from "vitest"
import { collectMatches, findHighlight, replaceMatches, setFindHighlightsEffect, setWorkspaceQuery } from "./find"
import { editorExtensions } from "./setup"

let view: EditorView | null = null

afterEach(() => {
  view?.destroy()
  view = null
  document.body.innerHTML = ""
})

describe("find highlights", () => {
  it("highlights literal workspace matches and clears stale marks", () => {
    view = new EditorView({ doc: "中文 A+b 中文 a+B", extensions: findHighlight() })
    view.dispatch({ effects: setWorkspaceQuery.of("中文 a+b") })
    expect(view.dom.querySelectorAll(".find-match")).toHaveLength(2)
    expect(view.dom.querySelector(".find-match-active")?.textContent).toBe("中文 A+b")
    view.dispatch({ changes: { from: 0, to: 1, insert: "英" } })
    expect(view.dom.querySelectorAll(".find-match")).toHaveLength(1)
    view.dispatch({ effects: setWorkspaceQuery.of("") })
    expect(view.dom.querySelector(".find-match")).toBeNull()
  })

  it("finds and selects in read-only mode without dispatching either kind of replacement", () => {
    view = new EditorView({
      state: EditorState.create({ doc: "alpha beta Alpha", extensions: EditorState.readOnly.of(true) }),
    })
    const matches = collectMatches(view, { query: "alpha", caseSensitive: false, regexp: false })
    expect(matches).toEqual([{ from: 0, to: 5 }, { from: 11, to: 16 }])
    const second = matches![1]
    view.dispatch({ selection: { anchor: second.from, head: second.to } })
    expect(view.state.sliceDoc(second.from, second.to)).toBe("Alpha")
    const unchanged = view.state
    replaceMatches(view, matches!, "x", second)
    expect(view.state).toBe(unchanged)
    replaceMatches(view, matches!, "x")
    expect(view.state).toBe(unchanged)
  })

  it("replaces a single match or all matches in writable mode", () => {
    view = new EditorView({ state: EditorState.create({ doc: "aa aa aa" }) })
    const query = { query: "aa", caseSensitive: true, regexp: false }
    const matches = collectMatches(view, query)!
    replaceMatches(view, matches, "x", matches[1])
    expect(view.state.doc.toString()).toBe("aa x aa")
    replaceMatches(view, collectMatches(view, query)!, "X")
    expect(view.state.doc.toString()).toBe("X x X")
  })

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
