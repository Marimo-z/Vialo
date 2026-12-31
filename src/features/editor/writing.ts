import { isolateHistory } from "@codemirror/commands"
import type { SyntaxNode } from "@lezer/common"
import { syntaxTree } from "@codemirror/language"
import { insertNewlineContinueMarkupCommand } from "@codemirror/lang-markdown"
import { Facet, Prec, type EditorState } from "@codemirror/state"
import { keymap, type EditorView } from "@codemirror/view"

export function inCode(state: EditorState, pos: number, afterInline = false) {
  for (let node: SyntaxNode | null = syntaxTree(state).resolve(pos, -1); node; node = node.parent) {
    if (node.name === "FencedCode" || node.name === "CodeBlock" || (node.name === "InlineCode" && !(afterInline && pos === node.to))) return true
  }
  return false
}

export const pairFences = Facet.define<boolean, boolean>({ combine: (values) => values.includes(true) })

const continueMarkdown = insertNewlineContinueMarkupCommand({ nonTightLists: false })

// Backspace clears the entire empty item. Enter follows the Markdown list hierarchy.
const emptyItem = /^((?:[ \t]*>[ \t]?)*)[ \t]*(?:[-+*]|\d{1,9}[.)])[ \t]+(?:\[[xX ]\][ \t]*)?$/

function exitEmptyItem(view: EditorView, backward: boolean) {
  const { head } = view.state.selection.main
  const line = view.state.doc.lineAt(head)
  if (head !== line.to && !(backward && head === line.from)) return false
  const match = emptyItem.exec(line.text)
  if (!match) return false
  // Let CodeMirror restore the parent marker and renumber following siblings.
  if (!backward && continueMarkdown(view)) return true
  const from = line.from + match[1].length
  view.dispatch({
    changes: { from, to: line.to },
    selection: { anchor: from },
    annotations: isolateHistory.of("full"),
    userEvent: backward ? "delete.backward" : "input",
    scrollIntoView: true,
  })
  return true
}

function insertBreak(view: EditorView, insert: string) {
  const { from, to } = view.state.selection.main
  view.dispatch({
    changes: { from, to, insert },
    selection: { anchor: from + insert.length },
    annotations: isolateHistory.of("full"),
    userEvent: "input",
    scrollIntoView: true,
  })
  return true
}

// Avoid applying paragraph spacing to structural Markdown lines.
function inParagraph(state: EditorState, pos: number) {
  let paragraph = false
  for (let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, -1); node; node = node.parent) {
    if (node.name === "ListItem" || node.name === "FencedCode") return false
    if (node.name === "Paragraph") paragraph = true
  }
  return paragraph
}

function endsHeading(state: EditorState, pos: number) {
  let node: SyntaxNode | null = syntaxTree(state).resolve(pos, -1)
  while (node?.parent && node.parent.name !== "Document") node = node.parent
  return node?.to === pos && /^(ATX|Setext)Heading[1-6]$/.test(node.name)
}

function paragraphBreak(state: EditorState, from: number) {
  const before = state.sliceDoc(state.doc.lineAt(from).from, from)
  const quote = /^(?: {0,3}>[ \t]?)+/.exec(before)?.[0]
  return quote ? "\n" + quote : "\n\n"
}

function enter(view: EditorView) {
  const { state } = view
  const selection = state.selection.main
  if (state.readOnly || view.composing || state.selection.ranges.length !== 1) return false
  const live = view.dom.classList.contains("is-live")
  if (!selection.empty) {
    return live && inParagraph(state, selection.from) && !inCode(state, selection.from, true)
      && insertBreak(view, paragraphBreak(state, selection.from))
  }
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
          annotations: isolateHistory.of("full"),
          userEvent: "input",
          scrollIntoView: true,
        })
        return true
      }
    }
  }
  if (inCode(state, selection.head, live)) return false
  if (live && exitEmptyItem(view, false)) return true
  // Reserve the heading separator before placing the caret in the new paragraph.
  // Otherwise the first typed character creates a gap and shifts the caret down.
  if (live && selection.head === line.to && endsHeading(state, line.to)) return insertBreak(view, "\n\n")

  // Continue the owning list after one or more hard-wrapped lines.
  if (live && prefix.trim() && selection.head === line.to && line.number > 1 && !inParagraph(state, selection.head)) {
    let first = line
    while (first.number > 1 && state.doc.line(first.number - 1).text.endsWith("  ")) first = state.doc.line(first.number - 1)
    if (first.number !== line.number) {
      const entry = /^((?:[ \t]*>[ \t]?)*[ \t]*)([-+*]|(\d+)[.)])[ \t]+(\[[xX ]\][ \t]+)?/.exec(first.text)
      if (entry) {
        const mark = entry[3] ? String(Number(entry[3]) + 1) + entry[2].slice(-1) : entry[2]
        return insertBreak(view, "\n" + entry[1] + mark + " " + (entry[4] ? "[ ] " : ""))
      }
    }
  }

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
      annotations: isolateHistory.of("full"),
      userEvent: "input",
    })
    return true
  }
  if (selection.head === line.to && /^(?: {0,3}>[ \t]?)+[ \t]*$/.test(prefix)) {
    const nested = prefix.indexOf(">") !== prefix.lastIndexOf(">")
    const from = nested ? line.from + prefix.lastIndexOf(">") : line.from
    // Separate prose immediately so Markdown can't continue the quote on the next keystroke.
    const insert = !nested && line.number > 1 && /^ {0,3}>/.test(state.doc.line(line.number - 1).text) ? "\n" : ""
    view.dispatch({
      changes: { from, to: line.to, insert },
      selection: { anchor: from + insert.length },
      annotations: isolateHistory.of("full"),
      userEvent: "input",
      scrollIntoView: true,
    })
    return true
  }
  if (live && prefix.trim() && inParagraph(state, selection.head)) {
    return insertBreak(view, paragraphBreak(state, selection.head))
  }
  return continueMarkdown(view)
}

function hardBreak(view: EditorView) {
  const { state } = view
  const { from, empty } = state.selection.main
  if (state.readOnly || view.composing || !empty || state.selection.ranges.length !== 1 || inCode(state, from, view.dom.classList.contains("is-live"))) return false
  const line = state.doc.lineAt(from)
  const before = line.text.slice(0, from - line.from)
  if (view.dom.classList.contains("is-live") && emptyItem.test(line.text)) return true
  if (!before.trim()) return false
  const quote = /^(?: {0,3}> ?)*/.exec(before)![0]
  if (view.dom.classList.contains("is-live") && /^ {0,3}#{1,6}\s/.test(before.slice(quote.length))) {
    return insertBreak(view, "<br>")
  }
  const marker = /^[ \t]*(?:[-+*]|\d+[.)])[ \t]+/.exec(before.slice(quote.length))
  const indent = marker ? " ".repeat(marker[0].length) : /^[ \t]*/.exec(before.slice(quote.length))![0]
  const insert = "  \n" + quote + indent
  const start = line.from + before.trimEnd().length
  view.dispatch({
    changes: { from: start, to: from, insert },
    selection: { anchor: start + insert.length },
    annotations: isolateHistory.of("full"),
    userEvent: "input",
    scrollIntoView: true,
  })
  return true
}

// Land inside the visible text rather than before a folded Markdown marker.
export function textStart(state: EditorState, number: number) {
  const line = state.doc.line(number)
  const marker = syntaxTree(state).resolve(line.from, 1)
  if (marker.name === "CodeMark" && marker.parent?.name === "FencedCode" &&
      marker.parent.from === line.from && state.doc.lineAt(marker.parent.to).number > number + 1) {
    return state.doc.line(number + 1).from
  }
  const prefix = /^(?: {0,3}>[ \t]?)*(?: {0,3}(?:#{1,6}|[-+*]|\d{1,9}[.)])[ \t]+(?:\[[ xX]\][ \t]+)?)?/.exec(line.text)![0]
  return line.from + prefix.length
}

function plainParagraph(state: EditorState, pos: number, side: -1 | 1) {
  let node = syntaxTree(state).resolve(pos, side)
  while (node.parent && node.parent.name !== "Document") node = node.parent
  return node.name === "Paragraph"
}

function blockTextEnd(state: EditorState, number: number) {
  const line = state.doc.line(number)
  const marker = syntaxTree(state).resolve(line.to, -1)
  return marker.name === "CodeMark" && marker.parent?.name === "FencedCode" &&
    number > state.doc.lineAt(marker.parent.from).number + 1 ? state.doc.line(number - 1).to : line.to
}

// Treat generated Markdown separators as one editing operation in live mode.
function eraseBreak(view: EditorView, backward: boolean) {
  const { state } = view
  const { empty, head } = state.selection.main
  if (!empty || state.selection.ranges.length !== 1 || state.readOnly || view.composing ||
      !view.dom.classList.contains("is-live") || inCode(state, head, true)) return false
  const line = state.doc.lineAt(head)
  const erase = (from: number, to: number, anchor = from) => {
    view.dispatch({ changes: { from, to }, selection: { anchor }, scrollIntoView: true,
      userEvent: backward ? "delete.backward" : "delete.forward" })
    return true
  }
  if (line.number === 1 && state.doc.lines > 1 && !line.text.trim()) {
    return erase(0, line.to + 1, textStart(state, 2) - line.to - 1)
  }
  const before = line.text.slice(0, head - line.from)
  const after = line.text.slice(head - line.from)
  if (/^(?:> *)* *#{1,6} /.test(line.text) && (backward ? before.endsWith("<br>") : after.startsWith("<br>"))) {
    return backward ? erase(head - 4, head) : erase(head, head + 4)
  }
  if (backward) {
    if (exitEmptyItem(view, true)) return true
    const heading = /^ {0,3}#{1,6}[ \t]+/.exec(line.text)
    if (heading && (head === line.from || before === heading[0])) return erase(line.from, line.from + heading[0].length)
    const quote = /^ {0,3}> ?/.exec(line.text)
    if (quote && (head === line.from || before === quote[0])) return erase(line.from, line.from + quote[0].length)
    const item = /^([ \t]*)(?:[-+*]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/.exec(line.text)
    if (item && (before === item[0] || !before)) {
      const indent = item[1]
      return erase(line.from, line.from + (indent ? Math.min(2, indent.length) : item[0].length))
    }
  }
  const { doc } = state
  if (backward && line.number > 1 && /^(?:> ?)*[ \t]*$/.test(before)) {
    const prev = doc.line(line.number - 1)
    if (prev.text.endsWith("  ") && prev.text.trim() && inCode(state, prev.to) === false) return erase(prev.to - 2, head)
    if (!before && prev.length && line.length && !plainParagraph(state, prev.to, -1)) {
      // A closing fence or quote can be immediately followed by prose.
      if (plainParagraph(state, head, 1)) {
        view.dispatch({ selection: { anchor: blockTextEnd(state, prev.number) }, userEvent: "select", scrollIntoView: true })
        return true
      }
    }
    if (!before && !prev.length && prev.number > 1) {
      const start = doc.line(prev.number - 1)
      if (start.length) {
        if (!line.length || (plainParagraph(state, start.to, -1) && plainParagraph(state, head, 1))) {
          return erase(start.to, head, blockTextEnd(state, start.number))
        }
        // Keep structural blocks separate, just as for forward Delete.
        view.dispatch({ selection: { anchor: blockTextEnd(state, start.number) }, userEvent: "select", scrollIntoView: true })
        return true
      }
    }
  }
  if (!backward && line.length && line.number < doc.lines) {
    const next = doc.line(line.number + 1)
    if (after === "  " && inParagraph(state, head)) return erase(head, next.from)
    if (!after && next.length && plainParagraph(state, head, -1) && !plainParagraph(state, next.from, 1)) {
      view.dispatch({ selection: { anchor: textStart(state, next.number) }, userEvent: "select", scrollIntoView: true })
      return true
    }
    if (!after && !next.length && next.number < doc.lines) {
      const following = doc.line(next.number + 1)
      // Joining structural blocks to the preceding text destroys their Markdown.
      if (following.length && (!plainParagraph(state, head, -1) || !plainParagraph(state, following.from, 1))) {
        view.dispatch({ selection: { anchor: textStart(state, following.number) }, userEvent: "select", scrollIntoView: true })
        return true
      }
      if (inParagraph(state, head) || endsHeading(state, head)) return erase(head, following.from)
    }
  }
  return false
}

export const writingKeys = Prec.highest(keymap.of([
  { key: "Backspace", run: view => eraseBreak(view, true) },
  { key: "Delete", run: view => eraseBreak(view, false) },
  { key: "Enter", run: enter },
  { key: "Shift-Enter", run: hardBreak },
]))
