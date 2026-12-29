/** @vitest-environment jsdom */
import { markdown } from "@codemirror/lang-markdown"
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { afterEach, describe, expect, it, vi } from "vitest"
import { webPaste, formatSmartPaste, smartPasteForSelection } from "./smartPaste"
import { copyAsMarkdown, pasteClipboard, plainText } from "./clipboard"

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

it("copies visible text, preserving paragraphs and hard breaks", () => {
  expect(plainText("## Title\n\n**bold**  \n[link](https://example.com)\n\nplain")).toBe("Title\nbold\nlink\n\nplain")
})

it("converts structured web clipboard without scripts or active URLs", () => {
  expect(webPaste('<h2>Title</h2><ul><li>A</li><li>B</li></ul><script>x</script>')).toBe("## Title\n\n- A\n- B")
  expect(webPaste('<a href="javascript:alert(1)">link</a>')).toBe("link")
})

it("turns tab-separated text into a table with escaped pipes", () => {
  expect(formatSmartPaste("A\tB\nx|y\tz", "")).toContain("x\\|y")
})

const mixed = '<h2>Title</h2><table><tr><th>A</th><th>B</th></tr><tr><td><b>x|y</b></td><td>2</td></tr></table>'

it("keeps headings and formatted table cells together", () => {
  expect(webPaste(mixed)).toMatch(/^## Title\n\n\| A.+\n\| -.+\n\| \*\*x\\\|y\*\*.*2/)
})

it("uses rich clipboard data for menu paste over a selection", async () => {
  const view = new EditorView({ doc: "old" })
  view.dispatch({ selection: { anchor: 0, head: 3 } })
  vi.stubGlobal("navigator", { clipboard: {
    readText: async () => "Title",
    read: async () => [{ types: ["text/html", "text/plain"], getType: async (type: string) => ({
      text: async () => type === "text/html" ? mixed : "Title",
    }) }],
  } })
  try {
    await pasteClipboard(view, true)
    expect(view.state.doc.toString()).toBe(webPaste(mixed))
  } finally {
    view.destroy()
    vi.unstubAllGlobals()
  }
})

it("recognizes Office headings and ignores presentation styles", () => {
  expect(webPaste('<p class="MsoHeading2" style="color:red">Report</p><p><span style="font-weight:700">Total</span></p>'))
    .toBe("## Report\n\n**Total**")
})

it("keeps Markdown source ahead of clipboard HTML", () => {
  expect(smartPasteForSelection(EditorState.create(), "## Source\n\nText", mixed)).toBeNull()
})

it("leaves rich text literal inside fenced code", () => {
  const state = EditorState.create({ doc: "~~~\ncode\n~~~", selection: { anchor: 5 }, extensions: markdown() })
  expect(smartPasteForSelection(state, "Title", mixed)).toBeNull()
})

it("keeps numbered lists and inline styles when copying from the web", () => {
  expect(webPaste('<ol start="4"><li><b>Start</b></li><li><a href="https://example.org">More</a></li></ol>'))
    .toBe("4. **Start**\n5. [More](https://example.org)")
})

it("separates a spreadsheet from surrounding prose", () => {
  const state = EditorState.create({ doc: "beforeafter", selection: { anchor: 6 } })
  expect(smartPasteForSelection(state, "Name\tCount\nItem\t2")).toMatch(/^\n\n\| Name .+\n.+\n.+Item.+\n\n$/)
})
