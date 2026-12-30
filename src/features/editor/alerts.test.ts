/** @vitest-environment jsdom */
import { forceParsing } from "@codemirror/language"
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { afterEach, describe, expect, it } from "vitest"
import { ALERT_KINDS, insertAlert, parseAlertKind, parseAlertKindFromQuotedLine } from "./alerts"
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
      selection: selection ?? { anchor: doc.length },
    }),
  })
  return view
}

describe("alerts", () => {
  it("renders distinct scalable outline icons for all alert types", () => {
    const editor = mount(ALERT_KINDS.map(kind => `> [!${kind}]\n> body\n`).join("\n"))
    forceParsing(editor, editor.state.doc.length, 1000)
    const icons = [...editor.dom.querySelectorAll(".vp-alert-title svg")]
    expect(icons).toHaveLength(ALERT_KINDS.length)
    expect(new Set(icons.map(icon => icon.querySelector("path")?.getAttribute("d"))).size).toBe(5)
    for (const icon of icons) {
      expect(icon.getAttribute("fill")).toBe("none")
      expect(icon.getAttribute("stroke")).toBe("currentColor")
      expect(icon.getAttribute("width")).toBe("1em")
    }
  })

  it("parses GitHub alert markers", () => {
    expect(parseAlertKind("[!NOTE]")).toBe("NOTE")
    expect(parseAlertKindFromQuotedLine("> [!warning]")).toBe("WARNING")
    expect(parseAlertKind("hello")).toBeNull()
  })

  it("inserts an empty alert ready for typing", () => {
    const editor = mount("")
    expect(insertAlert(editor, "TIP")).toBe(true)
    expect(editor.state.doc.toString()).toBe("> [!TIP]\n> ")
    expect(editor.state.selection.main.head).toBe(editor.state.doc.length)
  })

  it("wraps the current selection as alert body", () => {
    const editor = mount("keep safe", { anchor: 0, head: 9 })
    expect(insertAlert(editor, "CAUTION")).toBe(true)
    expect(editor.state.doc.toString()).toBe("> [!CAUTION]\n> keep safe\n")
  })
})
