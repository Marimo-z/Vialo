/** @vitest-environment jsdom */
import { undo } from "@codemirror/commands"
import { EditorState, StateEffect } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { afterEach, describe, expect, it } from "vitest"
import {
  activeMarks, clearHeading, clearInlineMarks, currentAlertKind, currentHeadingLevel, currentListKind, setHeading,
  toggleBold, toggleInlineCode, toggleItalic, toggleStrike, toggleBullet, toggleOrdered, toggleQuote, toggleTask, insertCodeBlock, insertTable,
} from "./format"
import { extractOutline } from "./outline"
import { editorExtensions, modeEffects } from "./setup"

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
  it("inserts an empty table between paragraphs with blank headers", () => {
    const editor = mount("beforeafter", { anchor: 6 })
    insertTable(editor)
    expect(editor.state.doc.toString()).toBe("before\n\n|  |  |\n| --- | --- |\n|  |  |\n\nafter")
    expect(editor.dom.querySelectorAll("th")).toHaveLength(2)
    expect(editor.dom.querySelector("th[data-placeholder]")).toBeNull()
    expect(editor.dom.querySelector("th.is-editing")?.textContent).toBe("")
    expect(editor.dom.querySelectorAll("td")).toHaveLength(2)
  })

  it("keeps the caret visible while a Setext underline becomes a list", () => {
    const editor = mount("正文\n-\n下一段", { anchor: 4 })
    expect(editor.contentDOM.querySelectorAll(".cm-line")[1].textContent).toBe("-")
    editor.dispatch(editor.state.replaceSelection(" "))
    expect(editor.contentDOM.querySelectorAll(".cm-line")[1].textContent).toBe("- ")
    editor.dispatch(editor.state.replaceSelection("你"))
    expect(editor.state.doc.toString()).toBe("正文\n- 你\n下一段")
  })

  it("pairs committed IME punctuation and consumes only its own closing mark", async () => {
    const editor = mount("")
    editor.focus()
    async function commit(data: string) {
      editor.dispatch(editor.state.replaceSelection(data))
      editor.contentDOM.dispatchEvent(new CompositionEvent("compositionend", { data, bubbles: true }))
      await Promise.resolve()
    }
    await commit("（")
    expect(editor.state.doc.toString()).toBe("（）")
    expect(editor.state.selection.main.head).toBe(1)
    await commit("你好")
    await commit("）")
    expect(editor.state.doc.toString()).toBe("（你好）")
    expect(editor.state.selection.main.head).toBe(4)
  })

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

describe("writing shortcuts", () => {
  it("leaves bold at its closing mark to continue in plain text", () => {
    const editor = mount("**重点**", { anchor: 4 })
    toggleBold(editor)
    editor.dispatch(editor.state.replaceSelection("正文"))
    expect(editor.state.doc.toString()).toBe("**重点**正文")
  })

  it("numbers only selected lines and preserves selection direction", () => {
    const editor = mount("one\ntwo\nthree", { anchor: 8, head: 0 })
    toggleOrdered(editor)
    expect(editor.state.doc.toString()).toBe("1. one\n2. two\nthree")
    expect(editor.state.selection.main.anchor).toBeGreaterThan(editor.state.selection.main.head)
    toggleOrdered(editor)
    expect(editor.state.doc.toString()).toBe("one\ntwo\nthree")
  })

  it("preserves task completion, blank lines, indentation and quotes", () => {
    const source = "- [x] done\n  - sub\n\n> later"
    const editor = mount(source, { anchor: 0, head: source.length })
    toggleTask(editor)
    expect(editor.state.doc.toString()).toBe("- [x] done\n  - [ ] sub\n\n> - [ ] later")
    toggleBullet(editor)
    expect(editor.state.doc.toString()).toBe("- done\n  - sub\n\n> - later")
  })

  it("quotes a list without stripping markers", () => {
    const editor = mount("- item", { anchor: 4 })
    toggleQuote(editor)
    expect(editor.state.doc.toString()).toBe("> - item")
    expect(editor.state.selection.main.head).toBe(6)
  })

  it("keeps whitespace outside emphasis and restores the full selection", () => {
    const editor = mount("  hello  ", { anchor: 9, head: 0 })
    toggleBold(editor)
    expect(editor.state.doc.toString()).toBe("  **hello**  ")
    toggleBold(editor)
    expect(editor.state.selection.main.anchor).toBe(9)
    expect(editor.state.doc.toString()).toBe("  hello  ")
  })

  it("uses longer delimiters for selected code with embedded backticks", () => {
    const editor = mount("a`b", { anchor: 0, head: 3 })
    toggleInlineCode(editor)
    expect(editor.state.doc.toString()).toBe("``a`b``")
    editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: "```\nx\n```" }, selection: { anchor: 0, head: 9 } })
    insertCodeBlock(editor)
    expect(editor.state.doc.line(1).text).toBe("````")
  })

  it.each([
    ["- [x] done", "- [x] done\n- [ ] "],
    ["- [ ] ", ""],
    ["- first\n- ", "- first\n"],
    ["> ", ""],
    ["1. hello", "1. hello\n2. "],
    ["```ts", "```ts\n\n```"],
    ["~~~", "~~~\n\n~~~"],
  ])("continues or closes Markdown on Enter for %s", (source, expected) => {
    const editor = mount(source, { anchor: source.length })
    editor.contentDOM.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }))
    expect(editor.state.doc.toString()).toBe(expected)
  })

  it.each([
    ["text `code`", false, "text `code`\n\n"],
    ["text `code`", true, "text `code`  \n"],
    ["正文", false, "正文\n\n"],
    ["正文", true, "正文  \n"],
    ["# 标题", false, "# 标题\n\n"],
    ["## 标题", false, "## 标题\n\n"],
    ["标题\n====", false, "标题\n====\n\n"],
    ["## 标题", true, "## 标题<br>"],
    ["> 引用", false, "> 引用\n> "],
    ["> [!WARNING]", false, "> [!WARNING]\n> "],
    ["> [!TIP]\n> 内容", false, "> [!TIP]\n> 内容\n> "],
    ["> > 引用", false, "> > 引用\n> > "],
    ["> 内容\n> ", false, "> 内容\n\n"],
    ["> > 内容\n> > ", false, "> > 内容\n> "],
    ["> 引用", true, "> 引用  \n> "],
    ["- 列表", true, "- 列表  \n  "],
    ["- [ ] 任务", true, "- [ ] 任务  \n  "],
    ["---", false, "---\n"],
  ] as const)("breaks %s with shift=%s", (source, shiftKey, expected) => {
    const editor = mount(source, { anchor: source.length })
    editor.contentDOM.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", shiftKey, bubbles: true, cancelable: true }))
    expect(editor.state.doc.toString()).toBe(expected)
  })

  it.each([
    ["> 引用", ""],
    ["> 引用", "\n\n下一段"],
    ["> [!WARNING]\n> 注意", ""],
    ["> [!WARNING]\n> 注意", "\n\n下一段"],
  ])("starts prose after two Enters in %s before %j", (block, tail) => {
    const editor = mount(block + tail, { anchor: block.length })
    const enter = () => editor.contentDOM.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }))
    enter()
    expect(editor.state.sliceDoc()).toBe(block + "\n> " + tail)
    enter()
    expect(editor.state.sliceDoc()).toBe(block + "\n\n" + tail)
    editor.dispatch(editor.state.replaceSelection("正文"), { userEvent: "input.type" })
    expect(editor.state.sliceDoc()).toBe(block + "\n\n正文" + tail)
    expect(editor.domAtPos(editor.state.selection.main.head).node.parentElement?.closest(".vp-quote")).toBeNull()
  })

  it("keeps the quote prefix when replacing a selection with Enter", () => {
    const editor = mount("> 前中后", { anchor: 4, head: 3 })
    editor.contentDOM.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))
    expect(editor.state.sliceDoc()).toBe("> 前\n> 后")
    expect(editor.state.selection.main.head).toBe(6)
  })

  it.each([
    ["## title\n\n", "## title"], ["body\n\n", "body"], ["body  \n", "body"], ["## title<br>", "## title"],
    ["- ", ""], ["  - ", ""], ["  - [x] ", ""],
    ["> > - [ ] ", "> > "], ["> 1) ", "> "],
  ])("erases one live separator in %s", (doc, expected) => {
    const editor = mount(doc, { anchor: doc.length })
    editor.contentDOM.dispatchEvent(new KeyboardEvent("keydown", { key: "Backspace", bubbles: true }))
    expect(editor.state.doc.toString()).toBe(expected)
  })

  it.each([
    ["Backspace", "", "正文", 0],
    ["Delete", "  ", "## 标题", 3],
    ["Backspace", " \t", "> 引用", 2],
    ["Backspace", "", "- [ ] 任务", 6],
    ["Backspace", "", "~~~js\nfoo\n~~~", 6],
    ["Delete", "", "| A |\n| --- |\n| B |", 0],
    ["Backspace", "", "\n正文", 0],
  ] as const)("removes just the first blank line with %s before %s%s", (key, blank, body, anchor) => {
    const doc = blank + "\n" + body
    const editor = mount(doc, { anchor: blank.length })
    editor.contentDOM.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }))
    expect(editor.state.sliceDoc()).toBe(body)
    expect(editor.state.selection.main.head).toBe(anchor)
    undo(editor)
    expect(editor.state.sliceDoc()).toBe(doc)
  })

  it.each(["## title", "~~~js\nfoo\n~~~", "> quote", "- item", "| A |\n| --- |\n| B |", "---"])(
    "keeps %s separate when deleting from the preceding paragraph", block => {
      const doc = "intro\n\n" + block
      const editor = mount(doc, { anchor: 5 })
      editor.contentDOM.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", bubbles: true }))
      expect(editor.state.sliceDoc()).toBe(doc)
      expect(editor.state.selection.main.head).toBeGreaterThanOrEqual(7)
    })

  it.each(["", "text", "text\n", "## title\n\n", "> quote", "~~~js\nfoo\n~~~", "| A |\n| --- |\n| B |"])(
    "offers one reusable writing line below %s", doc => {
      const editor = mount(doc)
      const click = () => editor.contentDOM.dispatchEvent(new MouseEvent("mousedown", {
        clientY: 300, bubbles: true, cancelable: true,
      }))
      const expected = doc && !doc.endsWith("\n") ? doc + "\n\n" : doc
      click()
      click()
      expect(editor.state.sliceDoc()).toBe(expected)
      expect(editor.state.selection.main.head).toBe(expected.length)
      if (expected !== doc) {
        undo(editor)
        expect(editor.state.sliceDoc()).toBe(doc)
      }
    })

  it.each(["> quote", "- item", "1. item", "- [x] done"])("starts fresh text after %s at EOF", block => {
    const doc = block + "\n"
    const editor = mount(doc, { anchor: doc.length })
    editor.dispatch(editor.state.replaceSelection("正文"), { userEvent: "input.type" })
    expect(editor.state.sliceDoc()).toBe(block + "\n\n正文")
    expect(editor.state.selection.main.head).toBe(editor.state.doc.length)
    undo(editor)
    expect(editor.state.sliceDoc()).toBe(doc)
  })

  it("still outdents a populated item without removing its marker", () => {
    const editor = mount("  - 正文", { anchor: 4 })
    editor.contentDOM.dispatchEvent(new KeyboardEvent("keydown", { key: "Backspace", bubbles: true }))
    expect(editor.state.doc.toString()).toBe("- 正文")
  })

  it.each([
    ["3. **运维智能体**\n   - 做法\n   - 关键点", ["   - ", "4. ", ""]],
    ["- 父项\n  - 子项\n    * 内容", ["    * ", "  - ", "- ", ""]],
    ["- 父项\n  1. 内容", ["  2. ", "- ", ""]],
    ["- 父项\n  + [x] 完成", ["  + [ ] ", "- ", ""]],
    ["9) 父项\n   - 子项", ["   - ", "10) ", ""]],
    ["- [x] 父项\n  - 子项", ["  - ", "- [ ] ", ""]],
    ["> - 引用", ["> - ", "> ", "\n"]],
  ] as const)("steps through parent lists on Enter and clears on Backspace: %s", (source, steps) => {
    const editor = mount(source, { anchor: source.length })
    const press = (key: string) => editor.contentDOM.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }))
    for (const suffix of steps) {
      press("Enter")
      expect(editor.state.doc.toString()).toBe(source + "\n" + suffix)
      expect(editor.state.selection.main.head).toBe(editor.state.doc.length)
    }
    editor.dispatch({ changes: { from: source.length + 1, to: editor.state.doc.length, insert: steps[0] },
      selection: { anchor: source.length + 1 + steps[0].length } })
    press("Backspace")
    expect(editor.state.doc.toString()).toBe(source + "\n" + (source.startsWith(">") ? "> " : ""))
  })

  it.each([["1. text  \n   next", "2. "], ["- [x] text  \n  next", "- [ ] "]])("continues wrapped %s", (doc, next) => {
    const editor = mount(doc, { anchor: doc.length })
    editor.contentDOM.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))
    expect(editor.state.doc.toString()).toBe(doc + "\n" + next)
  })

  it("keeps source mode Enter literal", () => {
    const editor = mount("正文", { anchor: 2 })
    editor.dispatch({ effects: modeEffects(true, "") })
    editor.contentDOM.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))
    expect(editor.state.doc.toString()).toBe("正文\n")
  })

  it("inserts a Markdown hard break inside a quoted list", () => {
    const source = "> - item"
    const editor = mount(source, { anchor: source.length })
    editor.contentDOM.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", shiftKey: true, bubbles: true }))
    expect(editor.state.doc.toString()).toBe("> - item  \n>   ")
  })
})

it.each([
  ["3. 计划", "\n\n   ", "   "],
  ["- [ ] 任务", "\n\n  ", "  "],
  ["> - 目标", "\n>\n>   ", ">   "],
  ["> ", "", "> "],
])("inserts a table at the body indentation of %s", (source, lead, indent) => {
  const editor = mount(source, { anchor: source.length })
  insertTable(editor)
  expect(editor.state.doc.toString()).toBe(source + lead + "|  |  |\n" + indent + "| --- | --- |\n" + indent + "|  |  |\n")
  expect(editor.dom.querySelector("th.is-editing")).toBeTruthy()
})

describe("line heading menu", () => {
  function clickLine(editor: EditorView, index: number) {
    const line = editor.contentDOM.querySelectorAll(".cm-line")[index]
    if (editor.dom.classList.contains("is-live")) {
      line.dispatchEvent(new PointerEvent("pointermove", { bubbles: true }))
      document.querySelector<HTMLButtonElement>(".bt-block-grip")?.click()
    } else {
      line.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, clientX: -10 }))
    }
    document.querySelector<HTMLButtonElement>(".line-block-menu > button")?.click()
    return document.querySelectorAll<HTMLButtonElement>(".line-heading-menu button[role=menuitemradio]")
  }

  it("formats only the clicked paragraph, can clear it and supports undo", () => {
    const editor = mount("first\n\nsecond", { anchor: 0, head: 13 })
    const buttons = clickLine(editor, 2)
    expect(buttons).toHaveLength(7)
    buttons[3].click()
    expect(editor.state.doc.toString()).toBe("first\n\n### second")
    clickLine(editor, 2)[0].click()
    expect(editor.state.doc.toString()).toBe("first\n\nsecond")
    undo(editor)
    expect(editor.state.doc.toString()).toBe("first\n\n### second")
  })

  it("keeps just one badge on the first line across soft and hard breaks", () => {
    const editor = mount("first\nsecond  \nthird\n\nnext", { anchor: 23 })
    editor.dispatch({ effects: modeEffects(true, "") })
    const lines = editor.contentDOM.querySelectorAll<HTMLElement>(".cm-line")
    expect(Array.from(lines, row => row.dataset.lineMark)).toEqual(["¶", undefined, undefined, undefined, "¶"])
    lines[2].dispatchEvent(new MouseEvent("mouseover", { bubbles: true }))
    expect(lines[0].classList.contains("paragraph-active")).toBe(true)
    lines[4].dispatchEvent(new MouseEvent("mouseover", { bubbles: true }))
    expect(lines[0].classList.contains("paragraph-active")).toBe(false)
    editor.dispatch({ selection: { anchor: 8 } })
    expect(editor.contentDOM.querySelector<HTMLElement>(".paragraph-active")?.dataset.lineMark).toBe("¶")
  })

  it.each([false, true])("reserves badges for top-level text and headings (source: %s)", source => {
    const editor = mount([
      "---", "title: metadata", "---", "", "## Heading", "", "Prose", "",
      "- item", "  continuation", "  - child", "", "1. ordered", "", "> quote", "",
      "<div>", "HTML", "</div>", "", "| a |", "| --- |", "| b |", "", "~~~js", "foo()", "~~~",
      "", "---", "", "![alt](foo.png)", "", "[TOC]",
    ].join("\n"))
    if (source) editor.dispatch({ effects: modeEffects(true, "") })
    const badges = editor.contentDOM.querySelectorAll<HTMLElement>("[data-line-mark]")
    expect(Array.from(badges, row => row.dataset.lineMark)).toEqual(source ? ["h2", "¶"] : [])
  })

  it("keeps the selection on cancel and lets the keyboard browse heading levels", () => {
    const editor = mount("## Title\n\nBody", { anchor: 10, head: 14 })
    const original = editor.state.selection
    const items = clickLine(editor, 0)
    expect(items[2].getAttribute("aria-checked")).toBe("true")
    expect(document.activeElement).toBe(items[2])
    items[2].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }))
    expect(document.activeElement).toBe(items[3])
    items[3].dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))
    expect(document.activeElement).toBe(document.querySelector(".line-block-menu > button"))
    document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles:true }))
    expect(editor.state.selection.eq(original)).toBe(true)
    expect(document.querySelector(".line-heading-menu")).toBeNull()
  })

  it("changes a Setext heading without leaving its underline behind", () => {
    const editor = mount("Title\n=====\n\nBody")
    clickLine(editor, 0)[2].click()
    expect(editor.state.doc.toString()).toBe("## Title\n\nBody")
  })

  it("protects code, tables and read-only notes", () => {
    const editor = mount("~~~\nx\n~~~\n\n| a |\n| --- |\n| b |")
    editor.dispatch({ effects: modeEffects(true, "") })
    // Stop the native selection handler that needs browser layout in jsdom.
    editor.dispatch({ effects: StateEffect.appendConfig.of(EditorView.domEventHandlers({ mousedown: () => true })) })
    expect(clickLine(editor, 1)).toHaveLength(0)
    expect(clickLine(editor, 4)).toHaveLength(0)
    editor.dispatch({ effects: modeEffects(true, "", false, undefined, true, true, true) })
    expect(clickLine(editor, 3)).toHaveLength(0)
  })
})
