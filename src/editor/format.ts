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

  const { from, to, anchor, head } = state.selection.main
  const pair = selectedWrapper(view, nodeName)
  const changes = state.changes(pair
    ? [{ from: pair.open.from, to: pair.open.to }, { from: pair.close.from, to: pair.close.to }]
    : [{ from, insert: marker }, { from: to, insert: marker }])
  const transaction = state.update({
    changes,
    selection: pair ? state.selection.map(changes) : EditorSelection.single(anchor + marker.length, head + marker.length),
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
  const end = view.state.doc.lineAt(selection.to).number
  const lines = []
  for (let number = start; number <= end; number += 1) lines.push(view.state.doc.line(number))
  return lines
}

function stripBlockPrefix(text: string) {
  return text
    .replace(/^#{1,6}[ \t]+/, "")
    .replace(/^>\s?/, "")
    .replace(/^([-*+]|\d+\.)\s+(\[[ xX]\]\s+)?/, "")
}

function leadingMarkupLength(text: string) {
  const match = /^(#{1,6}[ \t]+|>\s?|([-*+]|\d+\.)\s+(\[[ xX]\]\s+)?)/.exec(text)
  return match ? match[0].length : 0
}

function toggleLinePrefix(view: EditorView, prefix: string, pattern: RegExp) {
  if (!canEdit(view)) return false
  const lines = selectedLines(view)
  const allOn = lines.every((line) => pattern.test(line.text))
  const head = view.state.selection.main.head
  const focus = view.state.doc.lineAt(head)
  const focusLine = lines.find((line) => line.number === focus.number) ?? lines[0]
  const relative = Math.max(0, head - focusLine.from)

  let deltaBefore = 0
  let focusNext = focusLine.text
  const changes = lines.map((line) => {
    const next = allOn ? line.text.replace(pattern, "") : `${prefix}${stripBlockPrefix(line.text)}`
    if (line.number < focusLine.number) deltaBefore += next.length - (line.to - line.from)
    if (line.number === focusLine.number) focusNext = next
    return { from: line.from, to: line.to, insert: next }
  })

  const newFrom = focusLine.from + deltaBefore
  let cursor: number
  if (allOn) {
    const removed = leadingMarkupLength(focusLine.text)
    cursor = newFrom + Math.max(0, relative - removed)
  } else {
    const oldMarkup = leadingMarkupLength(focusLine.text)
    const contentOffset = Math.max(0, relative - oldMarkup)
    const contentLen = Math.max(0, focusNext.length - prefix.length)
    cursor = newFrom + prefix.length + Math.min(contentOffset, contentLen)
  }

  view.dispatch({
    changes,
    selection: { anchor: cursor },
  })
  return true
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
  const line = view.state.doc.lineAt(view.state.selection.main.head)
  const stripped = line.text.replace(/^#{1,6}[ \t]+/, "").replace(/\s+#+\s*$/, "")
  const current = /^(#{1,6})[ \t]+/.exec(line.text)
  const next =
    current && current[1].length === level
      ? stripped
      : `${"#".repeat(level)} ${stripped}`
  view.dispatch({
    changes: { from: line.from, to: line.to, insert: next },
    selection: { anchor: line.from + next.length },
  })
  return true
}

export function toggleQuote(view: EditorView): boolean {
  return toggleLinePrefix(view, "> ", /^>\s?/)
}

export function toggleBullet(view: EditorView): boolean {
  return toggleLinePrefix(view, "- ", /^[-*+]\s+/)
}

export function toggleOrdered(view: EditorView): boolean {
  return toggleLinePrefix(view, "1. ", /^\d+\.\s+/)
}

export function toggleTask(view: EditorView): boolean {
  return toggleLinePrefix(view, "- [ ] ", /^[-*+]\s+\[[ xX]\]\s+/)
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
  if (!canEdit(view)) return false
  const line = view.state.doc.lineAt(view.state.selection.main.head)
  const stripped = line.text.replace(/^#{1,6}[ \t]+/, "").replace(/\s+#+\s*$/, "")
  if (stripped === line.text) return false
  view.dispatch({
    changes: { from: line.from, to: line.to, insert: stripped },
    selection: { anchor: line.from + stripped.length },
  })
  return true
}

export function insertCodeBlock(view: EditorView, language = ""): boolean {
  if (!canEdit(view)) return false
  const selection = view.state.selection.main
  const selected = view.state.doc.sliceString(selection.from, selection.to)
  const lang = language.trim()
  const body = selected || ""
  const insert = `\`\`\`${lang}\n${body}\n\`\`\`\n`
  const cursor = selection.from + 3 + lang.length + 1 + body.length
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
  const insert = "|  |  |\n| --- | --- |\n|  |  |\n"
  view.dispatch({
    changes: { from: selection.from, to: selection.to, insert },
    selection: { anchor: selection.from + 2 },
  })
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
  const match = /^(#{1,6})[ \t]+/.exec(line.text)
  return match ? match[1].length : 0
}

export type ListKind = "bullet" | "ordered" | "task"

export function currentListKind(view: EditorView): ListKind | null {
  const line = view.state.doc.lineAt(view.state.selection.main.head).text
  if (/^[-*+]\s+\[[ xX]\]\s+/.test(line)) return "task"
  if (/^\d+\.\s+/.test(line)) return "ordered"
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
