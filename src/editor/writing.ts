import type { SyntaxNode } from "@lezer/common"
import { syntaxTree } from "@codemirror/language"
import { insertNewlineContinueMarkupCommand } from "@codemirror/lang-markdown"
import { Facet, Prec, type EditorState } from "@codemirror/state"
import { keymap, type EditorView } from "@codemirror/view"

export function inCode(state: EditorState, pos: number) {
  for (let node: SyntaxNode | null = syntaxTree(state).resolve(pos, -1); node; node = node.parent) {
    if (node.name === "FencedCode" || node.name === "CodeBlock" || node.name === "InlineCode") return true
  }
  return false
}

export const pairFences = Facet.define<boolean, boolean>({ combine: (values) => values.includes(true) })

const continueMarkdown = insertNewlineContinueMarkupCommand({ nonTightLists: false })

function enter(view: EditorView) {
  const { state } = view
  const selection = state.selection.main
  if (state.readOnly || view.composing || !selection.empty || state.selection.ranges.length !== 1) return false
  const line = state.doc.lineAt(selection.head)
  const prefix = line.text.slice(0, selection.head - line.from)
  if (selection.head === line.to && state.facet(pairFences)) {
    const fence = /^( {0,3})(`{3,}|~{3,})[^`]*$/.exec(prefix)
    if (fence) {
      const node = syntaxTree(state).resolve(line.from + fence[1].length, 1)
      const block = node.parent
      if (block?.name === "FencedCode" && block.firstChild?.from === node.from &&
          (block.lastChild?.name !== "CodeMark" || block.lastChild.from === node.from)) {
        const indent = fence[1]
        const insert = "\n" + indent + "\n" + indent + fence[2]
        view.dispatch({
          changes: { from: line.to, insert },
          selection: { anchor: line.to + 1 + indent.length },
          userEvent: "input",
          scrollIntoView: true,
        })
        return true
      }
    }
  }
  if (inCode(state, selection.head)) return false

  // A new task is always unchecked, even when continuing a completed one.
  const task = /^((?:[ \t]*>[ \t]?)*[ \t]*[-+*][ \t]+)\[[xX ]\][ \t]+/.exec(prefix)
  if (task) {
    const empty = !line.text.slice(task[0].length).trim()
    const insert = empty ? task[1].replace(/[-+*][ \t]+$/, "") : "\n" + task[1] + "[ ] "
    const from = empty ? line.from : selection.head
    view.dispatch({
      changes: { from, to: empty ? line.to : from, insert },
      selection: { anchor: from + insert.length },
      scrollIntoView: true,
      userEvent: "input",
    })
    return true
  }
  if (selection.head === line.to && /^ {0,3}(?:> ?)+[ \t]*$/.test(prefix)) {
    const from = line.from + prefix.lastIndexOf(">")
    view.dispatch({ changes: { from, to: line.to }, selection: { anchor: from }, userEvent: "input" })
    return true
  }
  return continueMarkdown(view)
}

function hardBreak(view: EditorView) {
  const { state } = view
  const { from, empty } = state.selection.main
  if (state.readOnly || view.composing || !empty || state.selection.ranges.length !== 1 || inCode(state, from)) return false
  const line = state.doc.lineAt(from)
  const before = line.text.slice(0, from - line.from)
  if (!before.trim()) return false
  const quote = /^(?: {0,3}> ?)*/.exec(before)![0]
  const marker = /^[ \t]*(?:[-+*]|\d+[.)])[ \t]+/.exec(before.slice(quote.length))
  const indent = marker ? " ".repeat(marker[0].length) : ""
  const insert = "  \n" + quote + indent
  const start = line.from + before.trimEnd().length
  view.dispatch({
    changes: { from: start, to: from, insert },
    selection: { anchor: start + insert.length },
    userEvent: "input",
    scrollIntoView: true,
  })
  return true
}

export const writingKeys = Prec.highest(keymap.of([
  { key: "Enter", run: enter },
  { key: "Shift-Enter", run: hardBreak },
]))
