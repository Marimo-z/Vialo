import { GFM, parser } from "@lezer/markdown"
import type { Text } from "@codemirror/state"
import { readFrontMatter } from "./frontmatter"

const markdown = parser.configure(GFM)
const trees = new WeakMap<Text, ReturnType<typeof markdown.parse>>()
function tree(doc: Text) {
  let parsed = trees.get(doc)
  if (!parsed) {
    const text = doc.toString()
    const end = readFrontMatter(text)?.to ?? 0
    parsed = markdown.parse("\n".repeat(end) + text.slice(end))
    trees.set(doc, parsed)
  }
  return parsed
}

export type Block = { from: number; to: number; kind: string; level: number }
export function blockAt(doc: Text, pos: number, section = false): Block {
  const line = doc.lineAt(pos)
  const start = line.from + Math.max(0, line.text.search(/\S/))
  let node = tree(doc).resolve(start, 1)
  while (node.parent && node.parent.name !== "Document" && node.name !== "ListItem") node = node.parent
  if (node.name === "Document") return { from: line.from, to: line.to, level: 0, kind: "Blank" }
  const level = Number(/Heading([1-6])$/.exec(node.name)?.[1] ?? 0)
  let to = node.to
  if (section && level) {
    for (let next = node.nextSibling; next; next = next.nextSibling) {
      const depth = Number(/Heading([1-6])$/.exec(next.name)?.[1])
      if (depth <= level) break
      to = next.to
    }
  }
  return { from: doc.lineAt(node.from).from, to: doc.lineAt(to).to, kind: node.name, level }
}

function renumber(text: string, touched: number[], original: Text, originalLines: number[], movedIndex: number) {
  const fixes: { at: number; digits: string; value: number }[] = []
  markdown.parse(text).iterate({
    enter(ref) {
      if (ref.name !== "OrderedList" || !touched.some((p) => p >= ref.from - 1 && p <= ref.to + 1)) return
      const items = ref.node.getChildren("ListItem")
      // Use a stationary sibling to recover the destination list's original
      // starting number, even if the first item has just moved away.
      const firstLine = text.slice(0, ref.from).split("\n").length - 1
      const sibling =
        firstLine === movedIndex && items.length > 1
          ? text.slice(0, items[1].from).split("\n").length - 1
          : firstLine
      const line = original.line(originalLines[sibling] + 1)
      let parent = tree(original).resolve(line.from + Math.max(0, line.text.search(/\S/)), 1)
      while (parent.parent && parent.name !== "OrderedList") parent = parent.parent
      let number =
        parent.name === "OrderedList" ? parseInt(original.sliceString(parent.from, parent.from + 9), 10) : undefined
      for (const item of items) {
        const digits = /^\d+/.exec(text.slice(item.from, item.from + 9))?.[0]
        if (!digits) continue
        if (number == null) number = Number(digits)
        fixes.push({ at: item.from, digits, value: number++ })
      }
    },
  })
  for (const { at, digits, value } of fixes.sort((a, b) => b.at - a.at)) {
    text = text.slice(0, at) + value + text.slice(at + digits.length)
  }
  return text
}

// A drop is a boundary between complete lines. Moving the subtree keeps its
// internal whitespace, including continuation paragraphs and fenced code.
export function moveBlock(doc: Text, block: Block, target: Block, after: boolean, depth = 0) {
  const lines = doc.toString().split("\n")
  const start = doc.lineAt(block.from).number - 1
  const end = doc.lineAt(block.to).number
  let dest = after ? doc.lineAt(target.to).number : doc.lineAt(target.from).number - 1
  const list = block.kind === "ListItem"
  if (dest > start && dest < end) return
  if ((dest === start || dest === end) && (!list || !depth)) return
  if (!list) {
    // Rotate a neighboring blank-line separator with the block. Otherwise
    // moving A below B in "A / blank / B" merges the two paragraphs.
    const down = dest > start
    let edge = down ? end : start
    if (down) while (edge < dest && !lines[edge].trim()) edge++
    else while (edge > dest && !lines[edge - 1].trim()) edge--
    const gap = down ? lines.slice(end, edge) : lines.slice(edge, start)
    const body = lines.slice(start, end)
    const between = down ? lines.slice(edge, dest) : lines.slice(dest, edge)
    if (!between.length) return
    lines.splice(
      Math.min(start, dest),
      down ? dest - start : end - dest,
      ...(down ? [...between, ...gap, ...body] : [...body, ...gap, ...between]),
    )
    const at = down ? dest - body.length : dest
    return { text: lines.join("\n"), anchor: lines.slice(0, at).reduce((n, s) => n + s.length + 1, 0) }
  }
  const originalLines = lines.map((_, i) => i)
  const moved = lines.splice(start, end - start)
  if (dest >= end) dest -= end - start
  {
    const base = moved[0].search(/\S/)
    const marker = /^(\s*)(?:[-*+]|\d+[.)])\s+/.exec(doc.lineAt(target.from).text)
    let indent = marker?.[1].length ?? 0
    if (depth > 0) {
      if (dest === 0) return
      for (let i = dest - 1; i >= 0; i--) {
        const parent = /^\s*(?:[-*+]|\d+[.)])\s+/.exec(lines[i])
        if (parent) {
          indent = Math.min(indent + depth * 2 + 1, parent[0].length)
          break
        }
        if (/^\S/.test(lines[i])) break
      }
    } else if (depth < 0) {
      const levels = [0]
      for (let i = dest - 1; i >= 0; i--) {
        const marker = /^(\s*)(?:[-*+]|\d+[.)])\s+/.exec(lines[i])
        if (marker && marker[1].length < indent && !levels.includes(marker[1].length)) levels.push(marker[1].length)
        if (/^\S/.test(lines[i])) break
      }
      indent = levels.sort((a, b) => b - a)[-depth - 1] ?? 0
    }
    for (let i = 0; i < moved.length; i++) {
      if (moved[i].trim()) moved[i] = " ".repeat(indent) + moved[i].replace(new RegExp("^ {0," + base + "}"), "")
    }
  }
  lines.splice(dest, 0, ...moved)
  originalLines.splice(dest, 0, ...originalLines.splice(start, end - start))
  const offset = (i: number) => lines.slice(0, i).reduce((n, s) => n + s.length + 1, 0)
  const value = lines.join("\n")
  const text = renumber(
    value,
    [offset(dest) + moved[0].search(/\S/), offset(start + (dest <= start ? moved.length : 0))],
    doc,
    originalLines,
    dest,
  )
  return {
    text,
    anchor: text
      .split("\n")
      .slice(0, dest)
      .reduce((n, s) => n + s.length + 1, 0),
  }
}
