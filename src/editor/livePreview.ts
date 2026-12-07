import { syntaxTree, ensureSyntaxTree } from "@codemirror/language"
import { Facet, StateEffect, StateField, type EditorState } from "@codemirror/state"
import { Decoration, EditorView, ViewPlugin, WidgetType, type DecorationSet, type ViewUpdate } from "@codemirror/view"
import type { SyntaxNode } from "@lezer/common"
import { fenceInfo, findMathRanges, renderKatex, renderMermaid } from "./diagrams"

export const resolveImageFacet = Facet.define<(url: string) => string, (url: string) => string>({
  combine: (values) => (values.length ? values[values.length - 1] : (url) => url),
})

export type PreviewOptions = {
  inlineMath: boolean
  blockMath: boolean
  mermaidDiagrams: boolean
}

export const defaultPreviewOptions: PreviewOptions = {
  inlineMath: true,
  blockMath: true,
  mermaidDiagrams: true,
}

export const previewOptionsFacet = Facet.define<PreviewOptions, PreviewOptions>({
  combine: (values) => (values.length ? values[values.length - 1] : defaultPreviewOptions),
})

class ImageWidget extends WidgetType {
  constructor(readonly src: string, readonly alt: string) {
    super()
  }
  eq(other: ImageWidget) {
    return other.src === this.src && other.alt === this.alt
  }
  toDOM() {
    const figure = document.createElement("figure")
    figure.className = "vp-figure"
    const image = document.createElement("img")
    image.src = this.src
    image.alt = this.alt
    image.draggable = false
    figure.appendChild(image)
    if (this.alt) {
      const caption = document.createElement("figcaption")
      caption.textContent = this.alt
      figure.appendChild(caption)
    }
    return figure
  }
  ignoreEvent() {
    return false
  }
}

class TaskWidget extends WidgetType {
  constructor(readonly checked: boolean, readonly from: number) {
    super()
  }
  eq(other: TaskWidget) {
    return other.checked === this.checked && other.from === this.from
  }
  toDOM(view: EditorView) {
    const input = document.createElement("input")
    input.type = "checkbox"
    input.className = "vp-task"
    input.checked = this.checked
    input.addEventListener("mousedown", (event) => event.preventDefault())
    input.addEventListener("change", () => {
      const current = view.state.doc.sliceString(this.from, this.from + 3)
      const next = current.toLowerCase().includes("x") ? "[ ]" : "[x]"
      view.dispatch({ changes: { from: this.from, to: this.from + 3, insert: next } })
    })
    return input
  }
  ignoreEvent() {
    return true
  }
}

class BulletWidget extends WidgetType {
  eq(_other: BulletWidget) {
    return true
  }
  toDOM() {
    const span = document.createElement("span")
    span.className = "vp-bullet"
    span.textContent = "•"
    return span
  }
  ignoreEvent() {
    return false
  }
}

class RuleWidget extends WidgetType {
  eq(_other: RuleWidget) {
    return true
  }
  toDOM() {
    const rule = document.createElement("hr")
    rule.className = "vp-hr"
    return rule
  }
  ignoreEvent() {
    return false
  }
}

class FrontWidget extends WidgetType {
  constructor(readonly text: string) {
    super()
  }
  eq(other: FrontWidget) {
    return other.text === this.text
  }
  toDOM() {
    const block = document.createElement("pre")
    block.className = "vp-frontmatter"
    block.textContent = this.text || "---"
    return block
  }
  ignoreEvent() {
    return false
  }
}

class TableWidget extends WidgetType {
  constructor(readonly source: string) {
    super()
  }
  eq(other: TableWidget) {
    return other.source === this.source
  }
  toDOM() {
    const wrap = document.createElement("div")
    wrap.className = "vp-table-wrap"
    const rows = parsePipeTable(this.source)
    if (!rows) {
      wrap.textContent = this.source
      return wrap
    }
    const table = document.createElement("table")
    const head = document.createElement("thead")
    const body = document.createElement("tbody")
    rows.forEach((cells, index) => {
      const row = document.createElement("tr")
      for (const cell of cells) {
        const element = document.createElement(index === 0 ? "th" : "td")
        element.textContent = cell
        row.appendChild(element)
      }
      ;(index === 0 ? head : body).appendChild(row)
    })
    table.appendChild(head)
    if (body.childNodes.length) table.appendChild(body)
    wrap.appendChild(table)
    return wrap
  }
  ignoreEvent() {
    return false
  }
}

class MathWidget extends WidgetType {
  constructor(readonly tex: string, readonly display: boolean) {
    super()
  }
  eq(other: MathWidget) {
    return other.tex === this.tex && other.display === this.display
  }
  toDOM() {
    return renderKatex(this.tex, this.display)
  }
  ignoreEvent() {
    return false
  }
}

class MermaidWidget extends WidgetType {
  constructor(readonly source: string) {
    super()
  }
  eq(other: MermaidWidget) {
    return other.source === this.source
  }
  toDOM() {
    const host = document.createElement("div")
    renderMermaid(this.source, host)
    return host
  }
  ignoreEvent() {
    return false
  }
}

function fenceBody(doc: EditorState["doc"], startLine: number, endLine: number): string {
  if (endLine <= startLine + 1) return ""
  const from = doc.line(startLine + 1).from
  const to = doc.line(endLine - 1).to
  return doc.sliceString(from, to)
}

function insideCode(state: EditorState, from: number, to: number): boolean {
  let node: SyntaxNode | null = syntaxTree(state).resolveInner(from, 1)
  for (; node; node = node.parent) {
    if (node.name === "FencedCode" || node.name === "CodeBlock" || node.name === "InlineCode") {
      if (from >= node.from && to <= node.to) return true
    }
  }
  return false
}

type Range = { from: number; to: number }
type StyleSpan = Range & { className: string }
type ReplaceSpan = Range & { deco: Decoration }

function parsePipeTable(source: string): string[][] | null {
  const lines = source.split("\n").map((line) => line.trim()).filter(Boolean)
  if (lines.length < 2 || !lines[0].includes("|")) return null
  if (!/^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(lines[1])) return null
  const rows = lines.filter((_, index) => index !== 1).map(splitRow).filter((row) => row.length > 0)
  return rows.length ? rows : null
}

function splitRow(line: string): string[] {
  let text = line.trim()
  if (text.startsWith("|")) text = text.slice(1)
  if (text.endsWith("|")) text = text.slice(0, -1)
  return text.split("|").map((cell) => cell.trim())
}

function frontMatter(state: EditorState): { from: number; to: number; inner: string } | null {
  const doc = state.doc
  if (doc.lines < 3 || doc.line(1).text.trim() !== "---") return null
  for (let line = 2; line <= doc.lines; line += 1) {
    if (doc.line(line).text.trim() !== "---") continue
    const from = 0
    const to = doc.line(line).to
    const innerFrom = doc.line(2).from
    const innerTo = line > 2 ? doc.line(line - 1).to : innerFrom
    return { from, to, inner: doc.sliceString(innerFrom, innerTo) }
  }
  return null
}

function selectionCovers(state: EditorState, from: number, to: number): boolean {
  const start = state.doc.lineAt(from).number
  const end = state.doc.lineAt(Math.max(from, Math.min(state.doc.length, to - 1))).number
  for (const range of state.selection.ranges) {
    const rangeStart = state.doc.lineAt(range.from).number
    const rangeEnd = state.doc.lineAt(range.to).number
    if (rangeStart <= end && rangeEnd >= start) return true
  }
  return false
}

function withSpace(state: EditorState, to: number): number {
  return to < state.doc.length && state.doc.sliceString(to, to + 1) === " " ? to + 1 : to
}

function takeReplaces(spans: ReplaceSpan[]): ReplaceSpan[] {
  const sorted = [...spans].sort((a, b) => a.from - b.from || b.to - a.to)
  const accepted: ReplaceSpan[] = []
  let end = -1
  for (const span of sorted) {
    if (span.to <= span.from || span.from < end) continue
    accepted.push(span)
    end = span.to
  }
  return accepted
}

function subtract(range: Range, holes: Range[]): Range[] {
  let parts = [range]
  for (const hole of holes) {
    const next: Range[] = []
    for (const part of parts) {
      if (hole.to <= part.from || hole.from >= part.to) {
        next.push(part)
        continue
      }
      if (hole.from > part.from) next.push({ from: part.from, to: hole.from })
      if (hole.to < part.to) next.push({ from: hole.to, to: part.to })
    }
    parts = next
  }
  return parts.filter((part) => part.to > part.from)
}

function paint(styles: StyleSpan[]): { from: number; to: number; classes: string[] }[] {
  type Event = { pos: number; close: boolean; className: string }
  const events: Event[] = []
  for (const style of styles) {
    if (style.to <= style.from) continue
    events.push({ pos: style.from, close: false, className: style.className })
    events.push({ pos: style.to, close: true, className: style.className })
  }
  events.sort((a, b) => a.pos - b.pos || Number(b.close) - Number(a.close))
  const active = new Map<string, number>()
  const pieces: { from: number; to: number; classes: string[] }[] = []
  let cursor = events[0]?.pos ?? 0
  let index = 0
  while (index < events.length) {
    const pos = events[index].pos
    if (pos > cursor && active.size) pieces.push({ from: cursor, to: pos, classes: [...active.keys()] })
    cursor = pos
    while (index < events.length && events[index].pos === pos) {
      const event = events[index]
      const count = active.get(event.className) ?? 0
      if (event.close) {
        if (count <= 1) active.delete(event.className)
        else active.set(event.className, count - 1)
      } else {
        active.set(event.className, count + 1)
      }
      index += 1
    }
  }
  return pieces
}

function hide(from: number, to: number): ReplaceSpan {
  return { from, to, deco: Decoration.replace({}) }
}

function childMarks(node: SyntaxNode): SyntaxNode[] {
  const marks: SyntaxNode[] = []
  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (child.name.endsWith("Mark")) marks.push(child)
  }
  return marks
}

function addLine(lines: Map<number, Set<string>>, pos: number, className: string) {
  const set = lines.get(pos) ?? new Set<string>()
  set.add(className)
  lines.set(pos, set)
}

function build(state: EditorState): DecorationSet {
  ensureSyntaxTree(state, state.doc.length, 80)
  const doc = state.doc
  const preview = state.facet(previewOptionsFacet)
  const replaces: ReplaceSpan[] = []
  const styles: StyleSpan[] = []
  const lines = new Map<number, Set<string>>()
  const matter = frontMatter(state)
  const matterConcealed = !!matter && !selectionCovers(state, matter.from, matter.to)
  if (matter) {
    const start = doc.lineAt(matter.from).number
    const end = doc.lineAt(Math.max(matter.from, matter.to - 1)).number
    for (let line = start; line <= end; line += 1) addLine(lines, doc.line(line).from, "vp-fm")
    if (matterConcealed) {
      replaces.push({
        from: matter.from,
        to: matter.to,
        deco: Decoration.replace({ widget: new FrontWidget(matter.inner), block: true }),
      })
    }
  }
  for (const range of state.selection.ranges) {
    const from = doc.lineAt(range.from).number
    const to = doc.lineAt(range.to).number
    for (let line = from; line <= to; line += 1) addLine(lines, doc.line(line).from, "vp-active")
  }

  const insideMatter = (from: number, to: number) => !!matter && from >= matter.from && to <= matter.to

  syntaxTree(state).iterate({
    enter(ref) {
      const node = ref.node
      if (node.name === "Document") return
      if (matterConcealed && insideMatter(node.from, node.to)) return false
      const concealedMatter = insideMatter(node.from, node.to)
      const active = selectionCovers(state, node.from, node.to)

      if (/^ATXHeading[1-6]$/.test(node.name) && !concealedMatter) {
        addLine(lines, doc.lineAt(node.from).from, `vp-h${node.name.slice(-1)}`)
      }
      if (/^SetextHeading[12]$/.test(node.name) && !concealedMatter) {
        addLine(lines, doc.lineAt(node.from).from, `vp-h${node.name.slice(-1)}`)
      }
      if (node.name === "HeaderMark" && !concealedMatter) {
        const parent = node.parent?.name ?? ""
        if (parent.startsWith("ATX") && !active) replaces.push(hide(node.from, withSpace(state, node.to)))
        if (parent.startsWith("Setext") && node.parent && !selectionCovers(state, node.parent.from, node.parent.to)) {
          const line = doc.lineAt(node.from)
          replaces.push(hide(line.from, Math.min(doc.length, line.to + 1)))
        }
      }
      if ((node.name === "Emphasis" || node.name === "StrongEmphasis" || node.name === "Strikethrough" || node.name === "InlineCode") && !concealedMatter) {
        const marks = childMarks(node)
        const className = node.name === "Emphasis" ? "vp-em" : node.name === "StrongEmphasis" ? "vp-strong" : node.name === "Strikethrough" ? "vp-strike" : "vp-code"
        if (marks.length >= 2 && marks[0].to < marks[marks.length - 1].from) {
          styles.push({ from: marks[0].to, to: marks[marks.length - 1].from, className })
        }
        for (const mark of marks) {
          if (active) styles.push({ from: mark.from, to: mark.to, className: "vp-syntax" })
          else replaces.push(hide(mark.from, mark.to))
        }
      }
      if (node.name === "Link") {
        const marks = node.getChildren("LinkMark")
        if (marks.length >= 2 && marks[0].to < marks[1].from) styles.push({ from: marks[0].to, to: marks[1].from, className: "vp-link" })
        if (!active) {
          for (let child = node.firstChild; child; child = child.nextSibling) {
            if (child.name === "LinkMark" || child.name === "URL") replaces.push(hide(child.from, child.to))
          }
        }
      }
      if (node.name === "Image" && !active) {
        const marks = node.getChildren("LinkMark")
        const url = node.getChild("URL")
        const alt = marks.length >= 2 ? doc.sliceString(marks[0].to, marks[1].from).trim() : ""
        const raw = url ? doc.sliceString(url.from, url.to).trim() : ""
        const src = state.facet(resolveImageFacet)(raw)
        replaces.push({ from: node.from, to: node.to, deco: Decoration.replace({ widget: new ImageWidget(src, alt) }) })
        return false
      }
      if (node.name === "TaskMarker") {
        const marker = doc.sliceString(node.from, node.to)
        replaces.push({
          from: node.from,
          to: node.to,
          deco: Decoration.replace({ widget: new TaskWidget(/x/i.test(marker), node.from) }),
        })
        return false
      }
      if (node.name === "ListMark" && !active && /^[-*+]$/.test(doc.sliceString(node.from, node.to))) {
        replaces.push({
          from: node.from,
          to: withSpace(state, node.to),
          deco: Decoration.replace({ widget: new BulletWidget() }),
        })
      }
      if (node.name === "QuoteMark" && !active) replaces.push(hide(node.from, withSpace(state, node.to)))
      if (node.name === "Blockquote") {
        const start = doc.lineAt(node.from).number
        const end = doc.lineAt(Math.max(node.from, node.to - 1)).number
        for (let line = start; line <= end; line += 1) addLine(lines, doc.line(line).from, "vp-quote")
      }
      if (node.name === "HorizontalRule" && !concealedMatter && !active) {
        const line = doc.lineAt(node.from)
        replaces.push({ from: line.from, to: line.to, deco: Decoration.replace({ widget: new RuleWidget(), block: true }) })
        return false
      }
      if (node.name === "FencedCode") {
        const startLine = doc.lineAt(node.from)
        const endLine = doc.lineAt(Math.max(node.from, node.to - 1))
        const info = fenceInfo(startLine.text)
        if (!active && endLine.number > startLine.number) {
          const body = fenceBody(doc, startLine.number, endLine.number)
          if (info === "mermaid" && preview.mermaidDiagrams) {
            replaces.push({
              from: node.from,
              to: node.to,
              deco: Decoration.replace({ widget: new MermaidWidget(body), block: true }),
            })
            return false
          }
          if ((info === "math" || info === "katex" || info === "latex") && preview.blockMath) {
            replaces.push({
              from: node.from,
              to: node.to,
              deco: Decoration.replace({ widget: new MathWidget(body.trim(), true), block: true }),
            })
            return false
          }
        }
        const contentStart = active ? startLine.number : startLine.number + 1
        const contentEnd = active ? endLine.number : endLine.number - 1
        if (contentEnd >= contentStart) {
          for (let line = contentStart; line <= contentEnd; line += 1) {
            addLine(lines, doc.line(line).from, "vp-code-line")
            if (line === contentStart) addLine(lines, doc.line(line).from, "vp-code-start")
            if (line === contentEnd) addLine(lines, doc.line(line).from, "vp-code-end")
          }
        }
        if (!active && endLine.number > startLine.number + 1) {
          replaces.push(hide(startLine.from, Math.min(doc.length, startLine.to + 1)))
          replaces.push(hide(endLine.from, Math.min(doc.length, endLine.to + 1)))
        }
      }
      if (node.name === "Table" && !active) {
        replaces.push({
          from: node.from,
          to: node.to,
          deco: Decoration.replace({ widget: new TableWidget(doc.sliceString(node.from, node.to)), block: true }),
        })
        return false
      }
      return undefined
    },
  })

  if (preview.inlineMath || preview.blockMath) {
    for (const range of findMathRanges(doc.toString())) {
      if (range.display ? !preview.blockMath : !preview.inlineMath) continue
      if (selectionCovers(state, range.from, range.to)) continue
      if (matter && range.from >= matter.from && range.to <= matter.to) continue
      if (insideCode(state, range.from, range.to)) continue
      replaces.push({
        from: range.from,
        to: range.to,
        deco: Decoration.replace({
          widget: new MathWidget(range.tex, range.display),
          block: range.display,
        }),
      })
    }
  }

  const accepted = takeReplaces(replaces)
  const holes = accepted.map(({ from, to }) => ({ from, to }))
  const painted = paint(styles.flatMap((style) => subtract(style, holes).map((part) => ({ ...part, className: style.className }))))
  const decorations = []
  for (const span of accepted) decorations.push(span.deco.range(span.from, span.to))
  for (const piece of painted) decorations.push(Decoration.mark({ class: piece.classes.join(" ") }).range(piece.from, piece.to))
  for (const [from, classes] of lines) decorations.push(Decoration.line({ class: [...classes].join(" ") }).range(from))
  return Decoration.set(decorations, true)
}

const refreshLive = StateEffect.define<null>()

const liveField = StateField.define<DecorationSet>({
  create(state) {
    return safeBuild(state)
  },
  update(value, transaction) {
    if (transaction.docChanged || transaction.selection || transaction.reconfigured || transaction.effects.some((effect) => effect.is(refreshLive))) {
      return safeBuild(transaction.state)
    }
    return value
  },
  provide: (field) => EditorView.decorations.from(field),
})

class TreeWatcher {
  tree: ReturnType<typeof syntaxTree>
  constructor(view: EditorView) {
    this.tree = syntaxTree(view.state)
  }
  update(update: ViewUpdate) {
    const tree = syntaxTree(update.state)
    if (tree === this.tree || update.docChanged || update.transactions.some((transaction) => transaction.effects.some((effect) => effect.is(refreshLive)))) {
      this.tree = tree
      return
    }
    this.tree = tree
    queueMicrotask(() => {
      if (update.view.state.doc === update.state.doc) update.view.dispatch({ effects: refreshLive.of(null) })
    })
  }
}

function safeBuild(state: EditorState): DecorationSet {
  try {
    return build(state)
  } catch (error) {
    console.error(error)
    return Decoration.none
  }
}

export function livePreview() {
  return [liveField, ViewPlugin.fromClass(TreeWatcher)]
}
