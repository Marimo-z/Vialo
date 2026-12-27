import { nestedTableInsert, tableEditEffect } from "./tableOps"
import { syntaxTree } from "@codemirror/language"
import { EditorSelection, type ChangeSet, type Text } from "@codemirror/state"
import type { EditorView } from "@codemirror/view"
import type { SyntaxNode } from "@lezer/common"

export type FenceInfo = {
  from: number
  to: number
  infoFrom: number
  infoTo: number
  info: string
}

/** Line-based fence scan — reliable even when the syntax tree is incomplete.
 *  Leading indent is allowed so fences inside list items (common in notes) still match. */
export function findFences(doc: Text): FenceInfo[] {
  const fences: FenceInfo[] = []
  let open: { from: number; marker: string; infoFrom: number; infoTo: number; info: string } | null = null
  for (let number = 1; number <= doc.lines; number += 1) {
    const line = doc.line(number)
    if (open) {
      const close = /^[ \t]*(```+|~~~+)\s*$/.exec(line.text)
      if (close && close[1][0] === open.marker[0] && close[1].length >= open.marker.length) {
        fences.push({
          from: open.from,
          to: line.to,
          infoFrom: open.infoFrom,
          infoTo: open.infoTo,
          info: open.info,
        })
        open = null
      }
      continue
    }
    const match = /^([ \t]*)(```+|~~~+)([^\n]*)$/.exec(line.text)
    if (!match) continue
    const indent = match[1]
    const marker = match[2]
    open = {
      from: line.from,
      marker,
      infoFrom: line.from + indent.length + marker.length,
      infoTo: line.from + match[0].length,
      info: match[3].trim(),
    }
  }
  return fences
}

function canEdit(view: EditorView): boolean {
  return !view.state.readOnly
}

// An empty pair or a pair touching other Markdown markers can be ambiguous to
// the parser. Keep its exact inverse while the document and selection match.
const lastWrap = new WeakMap<EditorView, {
  doc: Text
  marker: string
  selection: EditorSelection
  inverse: ChangeSet
  original: EditorSelection
}>()

function selectedWrapper(view: EditorView, nodeName: string) {
  const { from, to, empty } = view.state.selection.main
  if (empty) return null
  let node: SyntaxNode | null = syntaxTree(view.state).resolveInner(from, 1)
  for (; node; node = node.parent) {
    if (node.name !== nodeName) continue
    const open = node.firstChild
    const close = node.lastChild
    if (!open || !close || open.to > close.from) continue
    if ((from === node.from && to === node.to) || (from === open.to && to === close.from)) {
      return { open, close }
    }
  }
  return null
}

function wrap(view: EditorView, marker: string, nodeName: string): boolean {
  if (!canEdit(view)) return false
  const { state } = view
  const last = lastWrap.get(view)
  if (last && last.doc === state.doc && last.marker === marker && last.selection.eq(state.selection)) {
    view.dispatch({ changes: last.inverse, selection: last.original })
    lastWrap.delete(view)
    return true
  }

  const range = state.selection.main
  if (range.empty) {
    // Pressing the same shortcut at the closing mark resumes plain writing.
    const node = syntaxTree(state).resolve(range.head, 1)
    if (node.parent?.name === nodeName && node.from === range.head &&
        node.parent.lastChild?.from === node.from) {
      view.dispatch({ selection: { anchor: node.to }, scrollIntoView: true })
      return true
    }
  }
  const pair = selectedWrapper(view, nodeName)
  const selected = state.sliceDoc(range.from, range.to)
  if (selected && !selected.trim() && nodeName !== "InlineCode") return false
  let from = range.from
  let to = range.to
  let delimiter = marker
  let padding = ""
  if (nodeName === "InlineCode") {
    const longest = (selected.match(/`+/g) ?? []).reduce((size, run) => Math.max(size, run.length), 0)
    delimiter = marker.repeat(longest + 1)
    if (/^`|`$/.test(selected) || /^ .* $/.test(selected)) padding = " "
  } else {
    from += selected.length - selected.trimStart().length
    to -= selected.length - selected.trimEnd().length
  }
  const changes = state.changes(pair
    ? [{ from: pair.open.from, to: pair.open.to }, { from: pair.close.from, to: pair.close.to }]
    : [{ from, insert: delimiter + padding }, { from: to, insert: padding + delimiter }])
  const offset = delimiter.length + padding.length
  const reverse = range.anchor > range.head
  const transaction = state.update({
    changes,
    selection: pair ? state.selection.map(changes)
      : EditorSelection.single((reverse ? to : from) + offset, (reverse ? from : to) + offset),
    userEvent: "input.format",
    scrollIntoView: true,
  })
  view.dispatch(transaction)
  lastWrap.set(view, {
    doc: transaction.newDoc,
    marker,
    selection: transaction.newSelection,
    inverse: transaction.changes.invert(state.doc),
    original: state.selection,
  })
  return true
}

function selectedLines(view: EditorView) {
  const selection = view.state.selection.main
  const start = view.state.doc.lineAt(selection.from).number
  // A selection ending at column zero does not include that next paragraph.
  const end = view.state.doc.lineAt(selection.empty ? selection.to : selection.to - 1).number
  const lines = []
  for (let number = start; number <= end; number += 1) lines.push(view.state.doc.line(number))
  return lines
}

function applyPrefixes(view: EditorView, edits: { from: number; to: number; insert: string }[]) {
  if (!edits.length) return false
  const { state } = view
  const changes = state.changes(edits)
  const { anchor, head } = state.selection.main
  view.dispatch({
    changes,
    selection: EditorSelection.single(changes.mapPos(anchor, 1), changes.mapPos(head, 1)),
    userEvent: "input.format",
    scrollIntoView: true,
  })
  return true
}

const listPrefix = /^(?:[-*+]|\d+[.)])[ \t]+(?:\[[ xX]\][ \t]+)?/

function toggleLinePrefix(view: EditorView, kind: ListKind | "quote") {
  if (!canEdit(view)) return false
  const lines = selectedLines(view)
  const items = lines.filter((line) => lines.length === 1 || line.text.trim()).map((line) => {
    const indent = /^[ \t]*/.exec(line.text)![0]
    const text = line.text.slice(indent.length)
    const quote = kind === "quote" ? "" : /^(?:>[ \t]?)+/.exec(text)?.[0] ?? ""
    const body = text.slice(quote.length)
    const marker = (kind === "quote" ? /^>[ \t]?/ : listPrefix).exec(body)?.[0] ?? ""
    const from = line.from + indent.length + quote.length
    return { from, marker, indent, matches: kind === "quote" ? !!marker : listKind(body) === kind }
  })
  const remove = items.every((item) => item.matches)
  const numbers = new Map<number, number>()
  const edits = items.map(({ from, marker, indent, matches }) => {
    let insert = ""
    if (!remove) {
      if (kind === "ordered") {
        const depth = indent.length
        for (const level of numbers.keys()) if (level > depth) numbers.delete(level)
        const number = (numbers.get(depth) ?? 0) + 1
        numbers.set(depth, number)
        insert = number + ". "
      } else if (matches) {
        insert = marker
      } else {
        insert = kind === "quote" ? "> " : kind === "task" ? "- [ ] " : "- "
      }
    }
    return { from, to: from + marker.length, insert }
  })
  return applyPrefixes(view, edits)
}

export function toggleBold(view: EditorView): boolean {
  return wrap(view, "**", "StrongEmphasis")
}

export function toggleItalic(view: EditorView): boolean {
  return wrap(view, "*", "Emphasis")
}

export function toggleStrike(view: EditorView): boolean {
  return wrap(view, "~~", "Strikethrough")
}

export function toggleInlineCode(view: EditorView): boolean {
  return wrap(view, "`", "InlineCode")
}

export function insertLink(view: EditorView): boolean {
  if (!canEdit(view)) return false
  const selection = view.state.selection.main
  const text = view.state.doc.sliceString(selection.from, selection.to) || "text"
  const insert = `[${text}](url)`
  const urlStart = selection.from + text.length + 3
  view.dispatch({
    changes: { from: selection.from, to: selection.to, insert },
    selection: { anchor: urlStart, head: urlStart + 3 },
  })
  return true
}

export function setHeading(view: EditorView, level: number): boolean {
  if (!canEdit(view)) return false
  const lines = selectedLines(view)
  const items = lines.filter((line) => lines.length === 1 || line.text.trim()).map((line) => {
    const indent = /^ {0,3}/.exec(line.text)![0]
    const match = /^(#{1,6})(?:[ \t]+|$)/.exec(line.text.slice(indent.length))
    return { from: line.from + indent.length, marker: match?.[0] ?? "", level: match?.[1].length ?? 0 }
  })
  const clear = !level || items.every((item) => item.level === level)
  return applyPrefixes(view, items.filter((item) => !clear || item.level).map((item) => ({
    from: item.from, to: item.from + item.marker.length, insert: clear ? "" : "#".repeat(level) + " ",
  })))
}

export function toggleQuote(view: EditorView): boolean {
  return toggleLinePrefix(view, "quote")
}

export function toggleBullet(view: EditorView): boolean {
  return toggleLinePrefix(view, "bullet")
}

export function toggleOrdered(view: EditorView): boolean {
  return toggleLinePrefix(view, "ordered")
}

export function toggleTask(view: EditorView): boolean {
  return toggleLinePrefix(view, "task")
}

export function insertHorizontalRule(view: EditorView): boolean {
  if (!canEdit(view)) return false
  const line = view.state.doc.lineAt(view.state.selection.main.head)
  const insert = `${line.from === 0 || line.text === "" ? "" : "\n"}\n---\n\n`
  view.dispatch({
    changes: { from: line.to, insert },
    selection: { anchor: line.to + insert.length },
  })
  return true
}

export function clearHeading(view: EditorView): boolean {
  return setHeading(view, 0)
}

export function insertCodeBlock(view: EditorView, language = ""): boolean {
  if (!canEdit(view)) return false
  const selection = view.state.selection.main
  const selected = view.state.doc.sliceString(selection.from, selection.to)
  const lang = language.trim()
  const size = (selected.match(/^[ \t]*`{3,}/gm) ?? [])
    .reduce((length, run) => Math.max(length, run.trim().length + 1), 3)
  const fence = "`".repeat(size)
  const body = selected.endsWith("\n") ? selected.slice(0, -1) : selected
  const prefix = selection.from > view.state.doc.lineAt(selection.from).from ? "\n" : ""
  const insert = prefix + fence + lang + "\n" + body + "\n" + fence + "\n"
  const cursor = selection.from + prefix.length + size + lang.length + 1 + body.length
  view.dispatch({
    changes: { from: selection.from, to: selection.to, insert },
    selection: { anchor: cursor },
  })
  return true
}

export function insertMathBlock(view: EditorView): boolean {
  if (!canEdit(view)) return false
  const selection = view.state.selection.main
  const selected = view.state.doc.sliceString(selection.from, selection.to) || ""
  const insert = `$$\n${selected}\n$$\n`
  view.dispatch({
    changes: { from: selection.from, to: selection.to, insert },
    selection: { anchor: selection.from + 3 + selected.length },
  })
  return true
}

export function insertTable(view: EditorView): boolean {
  if (!canEdit(view)) return false
  const selection = view.state.selection.main
  const { doc } = view.state
  // Isolate the table so adjacent paragraphs cannot become headers or rows.
  const before = doc.sliceString(Math.max(0, selection.from - 2), selection.from)
  const after = doc.sliceString(selection.to, selection.to + 2)
  const prefix = !before || before === "\n" || before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n"
  const suffix = !after || after.startsWith("\n") ? "\n" : "\n\n"
  const source = "|  |  |\n| --- | --- |\n|  |  |"
  const nested = nestedTableInsert(view.state, source)
  const start = selection.from + (nested?.offset ?? prefix.length)
  const insert = (nested?.text ?? prefix + source) + suffix
  view.dispatch({
    changes: { from: selection.from, to: selection.to, insert },
    selection: { anchor: start + 2 },
    scrollIntoView: true,
    userEvent: "input.format",
  })
  // The cell must be mounted before the focus painter can activate it.
  if (view.dom.classList.contains("is-live")) {
    view.dispatch({
      selection: { anchor: start + 2 },
      effects: tableEditEffect.of({ from: start, row: 0, col: 0 }),
    })
  }
  return true
}

export function insertFootnote(view: EditorView): boolean {
  if (!canEdit(view)) return false
  const doc = view.state.doc
  const selection = view.state.selection.main
  let max = 0
  for (const match of doc.toString().matchAll(/\[\^(\d+)\]/g)) max = Math.max(max, Number(match[1]))
  const id = String(max + 1)
  const ref = `[^${id}]`
  const removed = selection.to - selection.from
  const def = `${doc.length === 0 || doc.sliceString(doc.length - 1) === "\n" ? "\n" : "\n\n"}[^${id}]: `
  const endFrom = doc.length
  view.dispatch({
    changes: [
      { from: selection.from, to: selection.to, insert: ref },
      { from: endFrom, insert: def },
    ],
    selection: { anchor: endFrom + (ref.length - removed) + def.length },
  })
  return true
}

export function insertLinkReference(view: EditorView): boolean {
  if (!canEdit(view)) return false
  const doc = view.state.doc
  const selection = view.state.selection.main
  const selected = doc.sliceString(selection.from, selection.to).trim() || "label"
  const ref = `[${selected}][${selected}]`
  const removed = selection.to - selection.from
  const def = `${doc.length === 0 || doc.sliceString(doc.length - 1) === "\n" ? "\n" : "\n\n"}[${selected}]: `
  const endFrom = doc.length
  view.dispatch({
    changes: [
      { from: selection.from, to: selection.to, insert: ref },
      { from: endFrom, insert: def },
    ],
    selection: { anchor: endFrom + (ref.length - removed) + def.length },
  })
  return true
}

export function insertToc(view: EditorView): boolean {
  if (!canEdit(view)) return false
  const selection = view.state.selection.main
  const prefix = selection.from > 0 && view.state.doc.sliceString(selection.from - 1, selection.from) !== "\n" ? "\n\n" : ""
  const insert = `${prefix}[TOC]\n\n`
  view.dispatch({
    changes: { from: selection.from, to: selection.to, insert },
    selection: { anchor: selection.from + insert.length },
  })
  return true
}

export function insertYamlFrontMatter(view: EditorView): boolean {
  const doc = view.state.doc
  if (doc.lines >= 3 && doc.line(1).text.trim() === "---") {
    view.dispatch({ selection: { anchor: doc.line(2).to } })
    return true
  }
  if (!canEdit(view)) return false
  const insert = "---\ntitle: \n---\n\n"
  view.dispatch({
    changes: { from: 0, insert },
    selection: { anchor: "---\ntitle: ".length },
  })
  return true
}

export function insertParagraphAbove(view: EditorView): boolean {
  if (!canEdit(view)) return false
  const doc = view.state.doc
  const line = doc.lineAt(view.state.selection.main.head)
  let start = line.number
  while (start > 1 && doc.line(start - 1).text.trim() !== "") start -= 1
  const pos = doc.line(start).from
  view.dispatch({
    changes: { from: pos, insert: "\n" },
    selection: { anchor: pos },
  })
  return true
}

export function insertParagraphBelow(view: EditorView): boolean {
  if (!canEdit(view)) return false
  const doc = view.state.doc
  const line = doc.lineAt(view.state.selection.main.head)
  let end = line.number
  while (end < doc.lines && doc.line(end + 1).text.trim() !== "") end += 1
  const pos = doc.line(end).to
  const insert = "\n\n"
  view.dispatch({
    changes: { from: pos, insert },
    selection: { anchor: pos + insert.length },
  })
  return true
}

export function fenceAt(view: EditorView, pos: number): FenceInfo | null {
  const fences = findFences(view.state.doc)
  const hit = fences.find((fence) => pos >= fence.from && pos <= fence.to)
  if (hit) return hit

  let node: SyntaxNode | null = syntaxTree(view.state).resolveInner(pos, 1)
  while (node && node.name !== "FencedCode") node = node.parent
  if (!node || node.name !== "FencedCode") return null
  const start = view.state.doc.lineAt(node.from)
  const match = /^([ \t]*)(```+|~~~+)([^\n]*)/.exec(start.text)
  if (!match) return null
  return {
    from: node.from,
    to: node.to,
    infoFrom: start.from + match[1].length + match[2].length,
    infoTo: start.from + match[0].length,
    info: match[3].trim(),
  }
}

export function fenceBodyRange(doc: Text, fence: FenceInfo): { from: number; to: number } | null {
  const startLine = doc.lineAt(fence.from)
  const endLine = doc.lineAt(Math.max(fence.from, fence.to - 1))
  if (endLine.number <= startLine.number + 1) return null
  const from = doc.line(startLine.number + 1).from
  const to = doc.line(endLine.number - 1).to
  return { from, to }
}

export function setFenceLanguage(view: EditorView, fence: FenceInfo, language: string): boolean {
  if (!canEdit(view)) return false
  const next = language.trim()
  view.dispatch({
    changes: { from: fence.infoFrom, to: fence.infoTo, insert: next ? ` ${next}` : "" },
  })
  return true
}

export function currentHeadingLevel(view: EditorView): number {
  const line = view.state.doc.lineAt(view.state.selection.main.head)
  const match = /^ {0,3}(#{1,6})(?:[ \t]+|$)/.exec(line.text)
  return match ? match[1].length : 0
}

export type ListKind = "bullet" | "ordered" | "task"

export function currentListKind(view: EditorView): ListKind | null {
  const line = view.state.doc.lineAt(view.state.selection.main.head).text
  return listKind(line.replace(/^[ \t]*(?:>[ \t]?)*[ \t]*/, ""))
}

function listKind(line: string): ListKind | null {
  if (/^(?:[-*+]|\d+[.)])\s+\[[ xX]\]\s+/.test(line)) return "task"
  if (/^\d+[.)]\s+/.test(line)) return "ordered"
  if (/^[-*+]\s+/.test(line)) return "bullet"
  return null
}

/** Resolve the alert type for the blockquote containing the caret, if any. */
export function currentAlertKind(view: EditorView): string | null {
  const doc = view.state.doc
  let number = doc.lineAt(view.state.selection.main.head).number
  if (!/^>\s?/.test(doc.line(number).text)) return null
  while (number > 1 && /^>\s?/.test(doc.line(number - 1).text)) number -= 1
  const match = /^>\s?\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*$/i.exec(doc.line(number).text)
  return match ? match[1].toUpperCase() : null
}

export type ActiveMarks = {
  bold: boolean
  italic: boolean
  strike: boolean
  code: boolean
  heading: number
  list: ListKind | null
  alert: string | null
}

/** Lightweight mark detection around the caret for toolbar pressed state. */
export function activeMarks(view: EditorView): ActiveMarks {
  const head = view.state.selection.main.head
  const names = new Set<string>()
  let node: SyntaxNode | null = syntaxTree(view.state).resolveInner(head, 1)
  for (; node; node = node.parent) names.add(node.name)
  return {
    bold: names.has("StrongEmphasis"),
    italic: names.has("Emphasis"),
    strike: names.has("Strikethrough"),
    code: names.has("InlineCode"),
    heading: currentHeadingLevel(view),
    list: currentListKind(view),
    alert: currentAlertKind(view),
  }
}

/** Strip common inline wrappers from the selection (or unwrap caret neighbors). */
export function clearInlineMarks(view: EditorView): boolean {
  if (!canEdit(view)) return false
  const selection = view.state.selection.main
  if (!selection.empty) {
    const text = view.state.doc.sliceString(selection.from, selection.to)
    const next = text
      .replace(/^\*\*(.+)\*\*$/s, "$1")
      .replace(/^\*(.+)\*$/s, "$1")
      .replace(/^~~(.+)~~$/s, "$1")
      .replace(/^`(.+)`$/s, "$1")
    if (next === text) return false
    view.dispatch({
      changes: { from: selection.from, to: selection.to, insert: next },
      selection: { anchor: selection.from, head: selection.from + next.length },
    })
    return true
  }
  // Empty selection: peel one wrap layer if the caret sits inside marks.
  const marks = activeMarks(view)
  if (marks.bold) return toggleBold(view)
  if (marks.italic) return toggleItalic(view)
  if (marks.strike) return toggleStrike(view)
  if (marks.code) return toggleInlineCode(view)
  return false
}
