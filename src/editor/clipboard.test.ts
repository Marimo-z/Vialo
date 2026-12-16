/** @vitest-environment jsdom */
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { afterEach, describe, expect, it, vi } from "vitest"
import { copyAsMarkdown, pasteClipboard } from "./clipboard"

describe("clipboard helpers", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    document.body.innerHTML = ""
  })

  it("copies the selection as markdown source", async () => {
    const writeText = vi.fn(async () => undefined)
    vi.stubGlobal("navigator", { clipboard: { writeText } })
    const parent = document.createElement("div")
    document.body.append(parent)
    const view = new EditorView({
      parent,
      state: EditorState.create({ doc: "hello **world**" }),
    })
    view.dispatch({ selection: { anchor: 6, head: 15 } })
    await copyAsMarkdown(view)
    expect(writeText).toHaveBeenCalledWith("**world**")
    view.destroy()
  })

  it("applies smart paste for bare URLs when enabled", async () => {
    vi.stubGlobal("navigator", {
      clipboard: { readText: async () => "https://example.com" },
    })
    const parent = document.createElement("div")
    document.body.append(parent)
    const view = new EditorView({
      parent,
      state: EditorState.create({ doc: "link" }),
    })
    view.dispatch({ selection: { anchor: 0, head: 4 } })
    await pasteClipboard(view, true)
    expect(view.state.doc.toString()).toBe("[link](https://example.com)")
    view.destroy()
  })
})

it("ignores a late paste after switching editor documents", async () => {
  const view = new EditorView({ state: EditorState.create({ doc: "first" }) })
  vi.stubGlobal("navigator", { clipboard: { readText: async () => "late" } })
  try {
    const pending = pasteClipboard(view, false)
    view.setState(EditorState.create({ doc: "second" }))
    await pending
    expect(view.state.doc.toString()).toBe("second")
  } finally {
    view.destroy()
    vi.unstubAllGlobals()
  }
})
