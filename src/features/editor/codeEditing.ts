import { bracketMatching, syntaxTree } from "@codemirror/language"
import { Prec, type EditorState } from "@codemirror/state"
import { Decoration, keymap, type EditorView } from "@codemirror/view"
import { resolveCodeLanguage } from "./codeHighlight"

const fourSpaces = new Set(["Python", "Java", "Kotlin", "C#", "Rust", "Swift", "PHP", "C", "C++", "PowerShell"])

function defaultCodeIndent(info: string) {
  const name = resolveCodeLanguage(info)?.name ?? ""
  return name === "Go" ? "\t" : fourSpaces.has(name) ? "    " : "  "
}

export function codeIndent(state: EditorState, start: number, end: number, base: string, info: string) {
  // Follow the first existing indentation level, including pasted tab-based code.
  for (let i = start; i <= Math.min(start + 39, end); i++) {
    const text = state.doc.line(i).text
    if (!text.startsWith(base)) continue
    const indent = /^(\t| {2}| {4})(?=\S)/.exec(text.slice(base.length))
    if (indent) return indent[1]
  }
  return defaultCodeIndent(info)
}

function blockAt(state: EditorState, pos: number) {
  const node = syntaxTree(state).resolve(pos, 1)
  return node.name === "FencedCode" ? node : node.parent?.name === "FencedCode" ? node.parent : null
}

function body(view: EditorView, linewise = false) {
  const { state } = view
  if (state.readOnly || view.composing || state.selection.ranges.length !== 1) return
  const { doc } = state
  const { from, to } = state.selection.main
  const first = doc.lineAt(from)
  const last = doc.lineAt(linewise && to > from && doc.lineAt(to).from === to ? to - 1 : to)
  const block = blockAt(state, first.from)
  if (!block) return
  const open = doc.lineAt(block.from)
  const close = block.lastChild
  if (first.number <= open.number || last.to > block.to ||
      (close?.name === "CodeMark" && close.from !== block.firstChild?.from && last.number >= doc.lineAt(close.from).number)) return
  const marker = /^([ \t]*)(?:\x60{3,}|~{3,})(.*)$/.exec(open.text)
  if (!marker) return
  const [, base, info] = marker
  const unit = codeIndent(state, open.number + 1, doc.lineAt(block.to).number, base, info)
  return { first, last, base, info, unit }
}

function shift(view: EditorView, direction: 1 | -1) {
  const context = body(view, true)
  if (!context) return false
  const { first, last, base, unit } = context
  const { state } = view
  const selected = state.selection.main
  if (selected.empty && direction === 1) {
    const column = selected.head - first.from - base.length
    const insert = unit === "\t" ? unit : unit.slice(Math.max(0, column) % unit.length)
    view.dispatch(state.replaceSelection(insert), { userEvent: "input.indent", scrollIntoView: true })
    return true
  }
  const edits = []
  for (let i = first.number; i <= last.number; i++) {
    const line = state.doc.line(i)
    const from = line.from + (line.text.startsWith(base) ? base.length : 0)
    const prefix = /^[ \t]*/.exec(line.text.slice(from - line.from))![0]
    const remove = prefix.startsWith("\t") ? 1 : Math.min(prefix.length, unit === "\t" ? state.tabSize : unit.length)
    if (direction === 1) edits.push({ from, insert: unit })
    else if (remove) edits.push({ from, to: from + remove })
  }
  if (edits.length) view.dispatch({ changes: edits, userEvent: "input.indent", scrollIntoView: true })
  return true
}

const closers = new Map([["{", "}"], ["[", "]"], ["(", ")"]])

function newline(view: EditorView) {
  const { state } = view
  const { from, to } = state.selection.main
  const context = body(view)
  if (!context) return false
  const { first, last, base, info, unit } = context
  const left = state.sliceDoc(first.from, from)
  const right = state.sliceDoc(to, last.to)
  const indent = /^[ \t]*/.exec(left)![0] || base
  const before = left.trimEnd()
  const opener = before.slice(-1)
  const close = closers.get(opener)
  const name = resolveCodeLanguage(info)?.name
  const extra = close || (name === "Python" && /:\s*(?:#.*)?$/.test(before) && !before.trimStart().startsWith("#"))
    || (name === "Shell" && /\b(?:then|do|case)\s*$/.test(before))
    || (name === "YAML" && before.endsWith(":"))
  const next = "\n" + indent + (extra ? unit : "")
  const split = close && right.trimStart().startsWith(close)
  view.dispatch({
    changes: { from, to: to + (split ? right.length - right.trimStart().length : 0),
      insert: next + (split ? "\n" + indent : "") },
    selection: { anchor: from + next.length },
    userEvent: "input.type",
    scrollIntoView: true,
  })
  return true
}

// Undo a Tab to the previous stop using the block's indentation, not the prose default.
function deleteIndent(view: EditorView) {
  const { state } = view
  const { head, empty } = state.selection.main
  if (!empty || !head || state.sliceDoc(head - 1, head) !== " ") return false
  const context = body(view)
  if (!context) return false
  const { first, base, unit } = context
  const left = state.sliceDoc(first.from, head)
  if (!left.startsWith(base) || !/^ +$/.test(left.slice(base.length)) || unit === "\t") return false
  const count = (left.length - base.length) % unit.length || unit.length
  view.dispatch({ changes: { from: head - count, to: head }, userEvent: "delete.backward", scrollIntoView: true })
  return true
}

// The hidden fence lines are structural. Never join them to the code body.
function atFenceEdge(view: EditorView, backward: boolean) {
  const { state } = view
  const range = state.selection.main
  if (!view.dom.classList.contains("is-live") || !range.empty || state.selection.ranges.length !== 1 ||
      view.composing || state.readOnly) return false
  const line = state.doc.lineAt(range.head)
  if (range.head !== (backward ? line.from : line.to)) return false
  const block = blockAt(state, line.from)
  if (!block || block.lastChild?.name !== "CodeMark") return false
  const open = state.doc.lineAt(block.from).number
  const close = state.doc.lineAt(block.lastChild.from).number
  return close > open + 1 && line.number === (backward ? open + 1 : close - 1)
}

export const codeEditing = [
  Prec.highest(keymap.of([
    { key: "Backspace", run: view => atFenceEdge(view, true) || deleteIndent(view) },
    { key: "Delete", run: view => atFenceEdge(view, false) },
    { key: "Tab", run: view => shift(view, 1), shift: view => shift(view, -1) },
    { key: "Enter", run: newline, shift: newline },
  ])),
  bracketMatching({
    renderMatch(match, state) {
      const block = blockAt(state, match.start.from)
      if (!block) return []
      const end = match.end && match.end.to <= block.to && match.end.from >= block.from ? match.end : null
      const mark = Decoration.mark({ class: end && match.matched ? "vp-bracket" : "vp-bracket-error" })
      return [match.start, ...(end ? [end] : [])].map(range => mark.range(range.from, range.to))
    },
  }),
]
