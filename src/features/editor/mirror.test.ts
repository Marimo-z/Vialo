import { EditorState } from "@codemirror/state"
import { history, undo, redo, undoDepth } from "@codemirror/commands"
import { afterEach, expect, it } from "vitest"
import { histories, historyExtension, mirrorChange, replicate } from "./mirror"

afterEach(() => histories.clear())

it("shares changes and undo history across source and locked views without moving the other caret", () => {
  let a = EditorState.create({
    doc: "title\nbody",
    selection: { anchor: 0 },
    extensions: [history(), historyExtension("note", 1)],
  })
  const first = a.update({ changes: { from: 0, insert: "# " } })
  a = first.state
  replicate("note", 1, first.changes, a)
  let b = EditorState.create({
    doc: a.doc,
    selection: { anchor: a.doc.length },
    extensions: [history(), historyExtension("note", 1)],
  })
  const second = b.update({ changes: { from: b.doc.length, insert: "!" } })
  b = second.state
  a = mirrorChange(a, second.changes, b)
  expect(a.doc.toString()).toBe("# title\nbody!")
  expect(undoDepth(a)).toBe(2)
  expect(a.selection.main.head).toBe(0)
  expect(
    undo({
      state: a,
      dispatch: (tr) => {
        a = tr.state
        b = mirrorChange(b, tr.changes, a)
      },
    }),
  ).toBe(true)
  expect(b.doc.toString()).toBe("# title\nbody")
  expect(
    redo({
      state: b,
      dispatch: (tr) => {
        b = tr.state
        a = mirrorChange(a, tr.changes, b)
      },
    }),
  ).toBe(true)
  expect(a.doc.eq(b.doc)).toBe(true)
  expect(a.doc.toString()).toBe("# title\nbody!")
  const reloaded = EditorState.create({ extensions: [history(), historyExtension("note", 2)] })
  expect(undoDepth(reloaded)).toBe(0)
})
