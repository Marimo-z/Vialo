/** @vitest-environment jsdom */
import { EditorView } from "@codemirror/view"
import { undo } from "@codemirror/commands"
import { afterEach, expect, it } from "vitest"
import { editorExtensions, modeEffects } from "./setup"

let view: EditorView
function open(text: string) {
  const anchor = text.indexOf("|")
  view = new EditorView({ parent: document.body, doc: text.replace("|", ""), extensions: editorExtensions([]) })
  view.dispatch({ selection: { anchor } })
}
function press(key: string, shiftKey = false) {
  view.contentDOM.dispatchEvent(new KeyboardEvent("keydown", { key, shiftKey, bubbles: true, cancelable: true }))
  return view.state.doc.toString()
}
afterEach(() => view.destroy())

it.each([
  ["js", "if (ok) {|}", "if (ok) {\n  |\n}"],
  ["py", "def main():|", "def main():\n    |"],
  ["yaml", "server:|", "server:\n  |"],
  ["go", "func main() {|}", "func main() {\n\t|\n}"],
  ["java", "    call();|", "    call();\n    |"],
  ["js", "    call();\nif (a) {|", "    call();\nif (a) {\n    |"],
])("indents %s on Enter", (lang, code, expected) => {
  const wrap = (value: string) => "~~~" + lang + "\n" + value + "\n~~~"
  open(wrap(code))
  expect(press("Enter")).toBe(wrap(expected.replace("|", "")))
  expect(view.state.selection.main.head).toBe(wrap(expected).indexOf("|"))
})

it.each([false, true])("reindents selected code between braces on Enter (shift=%s)", shift => {
  open("~~~js\n{|foo\nbar}\n~~~")
  view.dispatch({ selection: { anchor: 14, head: 7 } })
  expect(press("Enter", shift)).toBe("~~~js\n{\n  \n}\n~~~")
  expect(view.state.selection.main.head).toBe(10)
})

it("backs up to Python indentation stops without deleting the fence", () => {
  open("~~~py\n     |pass\n~~~")
  expect(press("Backspace")).toBe("~~~py\n    pass\n~~~")
  expect(press("Backspace")).toBe("~~~py\npass\n~~~")
  expect(press("Backspace")).toBe("~~~py\npass\n~~~")
})

it("indents blank lines and removes one level", () => {
  open("~~~python\n|\n~~~")
  expect(press("Tab")).toBe("~~~python\n    \n~~~")
  expect(press("Tab", true)).toBe("~~~python\n\n~~~")
})

it("indents a selection up to but excluding the closing fence and supports undo", () => {
  open("~~~js\n|one\ntwo\n~~~")
  view.dispatch({ selection: { anchor: 6, head: 14 } })
  expect(press("Tab")).toBe("~~~js\n  one\n  two\n~~~")
  expect(press("Tab", true)).toBe("~~~js\none\ntwo\n~~~")
  undo(view)
  expect(view.state.doc.toString()).toBe("~~~js\n  one\n  two\n~~~")
})

it("marks matched brackets, tokens and indent guides in live preview", () => {
  open("~~~graphql\nquery Get {|\n  name\n}\n~~~")
  expect(view.dom.querySelectorAll(".vp-bracket")).toHaveLength(2)
  expect(view.dom.querySelector(".tok-keyword")?.textContent).toBe("query")
  expect(view.dom.querySelector(".vp-indent")).toBeTruthy()
})

it("does not edit a locked code block", () => {
  open("~~~py\nif True:|\n~~~")
  view.dispatch({ effects: modeEffects(false, "", false, undefined, true, true, true) })
  expect(press("Enter")).toBe("~~~py\nif True:\n~~~")
})

it("keeps base indentation inside a list in source mode", () => {
  open("1. setup\n\n   ~~~python\n   if ok:|\n   ~~~")
  view.dispatch({ effects: modeEffects(true, "") })
  expect(press("Enter")).toContain("   if ok:\n       \n   ~~~")
})

it("marks an unmatched brace without pairing it to another block", () => {
  open("~~~js\n{|\n~~~\n\n~~~js\n}\n~~~")
  expect(view.dom.querySelectorAll(".vp-bracket-error")).toHaveLength(1)
  expect(view.dom.querySelectorAll(".vp-bracket")).toHaveLength(0)
})
