/** @vitest-environment jsdom */
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { afterEach, expect, it, vi } from "vitest"
import { applyScrollTop } from "./scrollRestore"

afterEach(() => {
  document.body.replaceChildren()
  vi.useRealTimers()
})

it("keeps restoring scrollTop through the follow-up animation frame", () => {
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => {
    fn(0)
    return 1
  })
  const parent = document.body.appendChild(document.createElement("div"))
  const view = new EditorView({
    parent,
    state: EditorState.create({
      doc: Array.from({ length: 80 }, (_, index) => `line ${index}`).join("\n"),
    }),
  })
  const writes: number[] = []
  view.requestMeasure = ((spec: { read: (view: EditorView) => number; write?: (value: number, view: EditorView) => void }) => {
    const value = spec.read(view)
    spec.write?.(value, view)
    writes.push(value)
  }) as EditorView["requestMeasure"]

  applyScrollTop(view, 480)
  expect(view.scrollDOM.scrollTop).toBe(480)
  expect(writes).toEqual([480])
  view.destroy()
})
