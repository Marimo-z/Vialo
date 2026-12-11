/** @vitest-environment jsdom */
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { afterEach, describe, expect, it } from "vitest"
import {
  activeMarks, clearHeading, clearInlineMarks, currentAlertKind, currentHeadingLevel, currentListKind, setHeading,
  toggleBold, toggleInlineCode, toggleItalic, toggleStrike,
} from "./format"
import { extractOutline } from "./outline"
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
  it("keeps the separator when starting a heading on a blank line", () => {
    const editor = mount("前言\n\n正文", { anchor: 3 })
    setHeading(editor, 2)
    expect(editor.state.doc.line(2).text).toBe("## ")
    editor.dispatch(editor.state.replaceSelection("背景"))
    const text = editor.state.doc.toString()
    expect(text).toBe("前言\n## 背景\n正文")
    expect(extractOutline(text)).toEqual([{ level: 2, text: "背景", line: 2, pos: 3 }])
  })

  const wrappers = [
    ["**", toggleBold], ["*", toggleItalic], ["~~", toggleStrike], ["`", toggleInlineCode],
  ] as const

  it.each(wrappers)("toggles %s twice, preserving a reversed selection", (marker, toggle) => {
    const editor = mount("a word b", { anchor: 6, head: 2 })
    const original = editor.state.selection
    toggle(editor)
    expect(editor.state.doc.toString()).toBe(`a ${marker}word${marker} b`)
    expect(editor.state.selection.main.anchor).toBe(6 + marker.length)
    expect(editor.state.selection.main.head).toBe(2 + marker.length)
    toggle(editor)
    expect(editor.state.doc.toString()).toBe("a word b")
    expect(editor.state.selection.eq(original)).toBe(true)
  })

  it.each(wrappers)("removes just the newly inserted empty %s pair", (marker, toggle) => {
    const editor = mount("ab", { anchor: 1 })
    toggle(editor)
    expect(editor.state.doc.toString()).toBe(`a${marker}${marker}b`)
    expect(editor.state.selection.main.head).toBe(1 + marker.length)
    toggle(editor)
    expect(editor.state.doc.toString()).toBe("ab")
    expect(editor.state.selection.main.head).toBe(1)
  })

  it.each(wrappers)("unwraps an existing %s pair around the selected text", (marker, toggle) => {
    const editor = mount(`${marker}word${marker}`, { anchor: marker.length, head: marker.length + 4 })
    toggle(editor)
    expect(editor.state.doc.toString()).toBe("word")
    expect(editor.state.selection.main.to).toBe(4)
  })

  it.each([
    ["**left**gap**right**", "gap", "**left****gap****right**"],
    ["**left** and **right**", "**left** and **right**", "****left** and **right****"],
    ["*inner*", "*inner*", "***inner***"],
    ["***inner***", "inner", "*inner*"],
    ["**outer *inner* end**", "**outer *inner* end**", "outer *inner* end"],
  ])("only toggles the chosen bold layer in %s", (source, selected, after) => {
    const from = source.indexOf(selected)
    const editor = mount(source, { anchor: from, head: from + selected.length })
    const original = editor.state.selection
    toggleBold(editor)
    expect(editor.state.doc.toString()).toBe(after)
    toggleBold(editor)
    expect(editor.state.doc.toString()).toBe(source)
    expect(editor.state.selection.eq(original)).toBe(true)
  })

  it("does not mistake selected bold markers for italic markers", () => {
    const editor = mount("**text**", { anchor: 0, head: 8 })
    toggleItalic(editor)
    expect(editor.state.doc.toString()).toBe("***text***")
    toggleItalic(editor)
    expect(editor.state.doc.toString()).toBe("**text**")
  })

  it("reports heading level from the caret line", () => {
    const editor = mount("## Title\n\nbody", { anchor: 3 })
    expect(currentHeadingLevel(editor)).toBe(2)
    expect(activeMarks(editor).heading).toBe(2)
  })

  it("detects bullet, ordered, and task list kinds", () => {
    expect(currentListKind(mount("- item", { anchor: 2 }))).toBe("bullet")
    expect(currentListKind(mount("1. item", { anchor: 3 }))).toBe("ordered")
    expect(currentListKind(mount("- [ ] item", { anchor: 6 }))).toBe("task")
    expect(currentListKind(mount("plain", { anchor: 2 }))).toBeNull()
  })

  it("detects GitHub alert kind from the surrounding quote block", () => {
    const editor = mount("> [!WARNING]\n> cliff\n", { anchor: 16 })
    expect(currentAlertKind(editor)).toBe("WARNING")
    expect(activeMarks(editor).alert).toBe("WARNING")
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
