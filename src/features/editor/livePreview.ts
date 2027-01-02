import { commandFor } from "../../app/keybindings"
import { isolateHistory } from "@codemirror/commands"
import { tableCellSize } from "./tableLayout"
import { expandActiveBlocks } from "./focusBlocks"
import { TaskWidget, BulletWidget, NumberWidget } from "./listWidgets"
import { readFrontMatter, splitTags } from "./frontmatter"
import { incrementalProse, trackWidgets, unformattedProse } from "./incrementalProse"
import { codeIndent } from "./codeEditing"
import { paintVisible, takeReplaces, type StyleSpan } from "./decorationRanges"
import { foldedRanges, syntaxTree, ensureSyntaxTree } from "@codemirror/language"
import { clipboardTable, clipboardText } from "./smartPaste"
import { inCode, textStart } from "./writing"
import { Prec, EditorSelection, Facet, StateEffect, StateField, EditorState } from "@codemirror/state"
import { Decoration, EditorView, keymap, ViewPlugin, WidgetType, type DecorationSet, type ViewUpdate } from "@codemirror/view"
import type { SyntaxNode } from "@lezer/common"
import { ALERT_LABELS, alertSvg, parseAlertKindFromQuotedLine, type AlertKind } from "./alerts"
import { editorBridge } from "./bridge"
import { fenceInfo, findMathRanges, renderKatex, renderMermaid } from "./diagrams"
import { fenceBodyRange, findFences } from "./format"
import { htmlEditEffect, htmlEditField, type HtmlEdit } from "./htmlEdit"
import { sanitizePreviewHtml } from "./htmlPreview"
import { isTocLine, parseOutline, renderToc, type AnchoredHeading } from "./outline"
import { useWorkspace, visibleSidebarState } from "../workspace/store"
import {
  findTableAt,
  tableEnd,
  parseTableSource,
  positionForTableCell,
  renderTableCellHtml,
  setCellValue, pasteCells,
  tableEditEffect,
  tableEditField,
} from "./tableOps"

export const imageDirectoryFacet = Facet.define<string, string>({
  combine: values => values[values.length - 1] ?? "",
})

export const resolveImageFacet = Facet.define<(url: string) => string, (url: string) => string>({
  combine: (values) => (values.length ? values[values.length - 1] : (url) => url),
})

export const resolveImageAsyncFacet = Facet.define<
  (url: string) => Promise<string>,
  (url: string) => Promise<string>
>({
  combine: (values) =>
    values.length ? values[values.length - 1] : async (url) => url,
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

// Record only a source range actually exposed by this decoration set.
// An ordinary prose caret must never consume Escape or cause a blur redraw.
type MediaEdit = { from: number; to: number; includeEnd: boolean }
const activeMedia = new WeakMap<DecorationSet, MediaEdit>()

function containsCaret(pos: number, from: number, to: number, includeEnd: boolean) {
  return pos >= from && (pos < to || (includeEnd && pos === to))
}

const mediaIntent = StateEffect.define<number | null>()
const mediaCaret = StateField.define<number | null>({
  create: () => null,
  update(pos, tr) {
    for (const effect of tr.effects) {
      if (effect.is(mediaIntent)) return effect.value
      if (effect.is(htmlEditEffect)) return null
    }
    if (tr.reconfigured || tr.startState.readOnly) return null
    const range = tr.newSelection.main
    if (tr.docChanged) return range.head
    if (!tr.selection || !range.empty) return pos
    if (tr.isUserEvent("select.pointer")) {
      const active = activeMedia.get(tr.startState.field(liveField))
      return active && containsCaret(range.head, active.from, active.to, active.includeEnd) ? range.head : null
    }
    return range.head
  },
})

// Keep the clicked line under the pointer when a taller source block above
// it folds up. Measure after CM has updated the height map, outside dispatch.
function pinLine(view: EditorView, pos: number) {
  const doc = view.state.doc
  const offset = view.lineBlockAt(pos).top - view.scrollDOM.scrollTop
  view.requestMeasure({
    key: pinLine,
    read(current) {
      if (current.state.doc !== doc) return null
      return current.lineBlockAt(pos).top - offset
    },
    write(top, current) {
      if (top !== null && Math.abs(top - current.scrollDOM.scrollTop) > 1) current.scrollDOM.scrollTop = top
    },
  })
}

const dragThreshold = 4
const draggedPreviews = new WeakSet<Element>()
const diagramHeight = new WeakMap<EditorView, { from: number; height: number }>()

// Let CodeMirror start native selection on mouse down. Only a completed
// click may replace the widget with editable text.
function bindPreview(root: HTMLElement, view: EditorView, from?: number, to?: number,
  htmlPosition?: (event: MouseEvent) => number) {
  root.dataset.previewSource = ""
  if (from != null && to != null) { root.dataset.toolFrom = String(from); root.dataset.toolTo = String(to) }
  let press: { x: number; y: number } | null = null
  root.addEventListener("mousedown", event => {
    draggedPreviews.delete(root)
    press = { x: event.clientX, y: event.clientY }
  })
  root.addEventListener("click", event => {
    const start = press
    press = null
    if (isReadingOnly(view.state) || event.button !== 0 || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return
    if (event.target instanceof Element && event.target.closest("a")) return
    if (draggedPreviews.has(root) || (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > dragThreshold)) return
    if (!start && event.detail > 0) return
    event.preventDefault()
    event.stopPropagation()
    if (event.detail === 1 && !root.dispatchEvent(new CustomEvent("vialo-select", { bubbles: true, cancelable: true }))) return
    const begin = from ?? view.posAtDOM(root)
    const end = to ?? view.state.doc.lineAt(begin).to
    const line = view.state.doc.lineAt(begin)
    const body = /^\s*(?:`{3,}|~{3,})/.test(line.text) && line.to < end ? line.to + 1 : begin + 1
    const anchor = Math.max(begin, Math.min(end - 1, htmlPosition?.(event) ?? body))
    const edit = htmlPosition ? htmlEditEffect.of({ from: begin, to: end }) : mediaIntent.of(anchor)
    if (root.classList.contains("vp-mermaid")) {
      diagramHeight.set(view, { from: begin, height: root.offsetHeight })
    }
    pinLine(view, begin)
    view.dispatch({ selection: { anchor }, effects: edit })
    view.focus()
  })
}

// Virtualized lines are mounted again when scrolling back. Reserve the last
// known intrinsic size until the async URL resolves, without retaining bitmaps.
const imageSizes = new WeakMap<EditorView, Map<string, [number, number]>>()
function reserveImage(view: EditorView, image: HTMLImageElement, key: string) {
  if (!key || key.length > 2048) return
  const size = imageSizes.get(view)?.get(key)
  const autoWidth = !image.hasAttribute("width") && !image.style.width
  if (size) {
    image.style.aspectRatio = "auto " + size[0] + " / " + size[1]
    if (autoWidth) image.style.width = size[0] + "px"
  }
  function release() {
    if (!size) return
    image.style.removeProperty("aspect-ratio")
    if (autoWidth) image.style.removeProperty("width")
  }
  image.addEventListener("error", release, { once: true })
  image.addEventListener("load", () => {
    release()
    if (!image.naturalWidth || !image.naturalHeight) return
    let sizes = imageSizes.get(view)
    if (!sizes) imageSizes.set(view, sizes = new Map())
    if (sizes.size >= 256) sizes.delete(sizes.keys().next().value!)
    sizes.set(key, [image.naturalWidth, image.naturalHeight])
  }, { once: true })
}

class ImageWidget extends WidgetType {
  constructor(
    readonly src: string,
    readonly alt: string,
    readonly width?: number,
    readonly center = false,
    readonly caption = true,
    readonly resolveAsync?: (url: string) => Promise<string>,
    readonly rawSrc?: string,
    readonly from = 0,
    readonly to = 0,
  ) {
    super()
  }
  eq(other: ImageWidget) {
    return (
      other.src === this.src &&
      other.alt === this.alt &&
      other.width === this.width &&
      other.center === this.center &&
      other.caption === this.caption &&
      other.rawSrc === this.rawSrc &&
      other.from === this.from &&
      other.to === this.to
    )
  }
  toDOM(view: EditorView) {
    const figure = document.createElement("figure")
    figure.className = this.center ? "vp-figure is-center" : "vp-figure"
    if (this.to > this.from) {
      figure.dataset.mediaFrom = String(this.from)
      figure.dataset.mediaTo = String(this.to)
    }
    const image = document.createElement("img")
    image.alt = this.alt
    image.draggable = false
    if (this.width) image.width = this.width
    reserveImage(view, image, this.src || this.rawSrc || "")
    const remasure = () => view.requestMeasure()
    image.addEventListener("error", () => {
      figure.classList.add("is-broken")
      remasure()
    })
    image.addEventListener("load", () => {
      figure.classList.remove("is-broken")
      remasure()
    })
    const pending = this.rawSrc && this.resolveAsync ? this.resolveAsync(this.rawSrc) : null
    if (pending) {
      // Assign src only after the file is exposed. A denied asset request is cached by the webview.
      void pending.then((url) => {
        if (image.isConnected) image.src = url || this.src
      })
    } else if (this.src) {
      image.src = this.src
    }
    figure.appendChild(image)
    if (this.caption && this.alt) {
      const caption = document.createElement("figcaption")
      caption.textContent = this.alt
      figure.appendChild(caption)
    }
    bindPreview(figure, view, this.from, this.to)
    return figure
  }
  ignoreEvent() {
    return false
  }
}

function htmlImageResolveKey(html: string, resolveSync: (url: string) => string) {
  return [...html.matchAll(/\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)]
    .map((match) => resolveSync((match[1] ?? match[2] ?? match[3] ?? "").trim()))
    .join("\n")
}

/** Render a Markdown HTML block/tag the way Typora does for README chrome. */
class HtmlWidget extends WidgetType {
  constructor(
    readonly html: string,
    readonly from: number,
    readonly to: number,
    readonly block: boolean,
    readonly resolveSync: (url: string) => string,
    readonly resolveAsync?: (url: string) => Promise<string>,
    readonly readOnly = false,
    readonly resolveKey = "",
  ) {
    super()
  }
  eq(other: HtmlWidget) {
    return (
      other.html === this.html &&
      other.from === this.from &&
      other.to === this.to &&
      other.block === this.block &&
      other.readOnly === this.readOnly &&
      other.resolveKey === this.resolveKey
    )
  }
  toDOM(view: EditorView) {
    const root: HTMLElement = document.createElement(this.block ? "div" : "span")
    root.className = this.block ? "vp-html" : "vp-html is-inline"
    if (this.block && this.to > this.from) {
      root.dataset.mediaFrom = String(this.from)
      root.dataset.mediaTo = String(this.to)
    }
    // Inline beat CM's inherited pre-wrap so README badge/nav rows stay on one line.
    root.style.whiteSpace = "normal"
    const badge = document.createElement("span")
    badge.className = "vp-html-badge"
    badge.setAttribute("aria-hidden", "true")
    badge.textContent = "HTML"
    root.appendChild(badge)
    const body = document.createElement(this.block ? "div" : "span")
    body.className = "vp-html-body"
    body.innerHTML = sanitizePreviewHtml(this.html)
    root.appendChild(body)
    for (const image of body.querySelectorAll("img")) {
      const raw = image.getAttribute("src")?.trim() ?? ""
      // Never let the browser request the unresolved relative path — Tauri caches denials.
      image.removeAttribute("src")
      image.draggable = false
      // Async image decode changes widget height — remasure or clicks below land on the wrong line.
      const remasure = () => view.requestMeasure()
      image.addEventListener("error", () => {
        image.classList.add("is-broken")
        remasure()
      })
      image.addEventListener("load", () => {
        image.classList.remove("is-broken")
        remasure()
      })
      const sync = raw ? this.resolveSync(raw) : ""
      reserveImage(view, image, sync || raw)
      if (raw && this.resolveAsync) {
        void this.resolveAsync(raw).then((url) => {
          if (image.isConnected) image.src = url || sync || raw
        })
      } else if (sync || raw) {
        image.src = sync || raw
      }
    }
    for (const link of body.querySelectorAll("a[href]")) {
      link.addEventListener("click", (event) => {
        event.preventDefault()
        event.stopPropagation()
        const href = link.getAttribute("href")
        if (href) editorBridge.onLink(href)
      })
      link.addEventListener("mousedown", (event) => event.stopPropagation())
    }
    if (!this.readOnly) {
      bindPreview(root, view, this.from, this.to, (event) => {
        const target = event.target instanceof Element ? event.target : body
        if (target instanceof HTMLImageElement) {
          const index = [...body.querySelectorAll("img")].indexOf(target)
          const tag = [...this.html.matchAll(/<img\b/gi)][index]
          if (tag) return this.from + tag.index
        }
        const point = root.ownerDocument.caretRangeFromPoint?.(event.clientX, event.clientY)
        if (point?.startContainer.nodeType === Node.TEXT_NODE && body.contains(point.startContainer)) {
          const raw = point.startContainer.textContent
          const at = raw ? this.html.indexOf(raw) : -1
          if (at >= 0) return this.from + at + point.startOffset
        }
        const text = target.textContent?.trim()
        const offset = text ? this.html.indexOf(text) : -1
        return this.from + (offset >= 0 ? offset : this.html.search(/\S/))
      })
    }
    return root
  }
  ignoreEvent(event: Event) {
    return event.type === "click"
  }
}

class AlertTitleWidget extends WidgetType {
  constructor(readonly kind: AlertKind, readonly readOnly = false) {
    super()
  }
  eq(other: AlertTitleWidget) {
    return other.kind === this.kind && other.readOnly === this.readOnly
  }
  toDOM(view: EditorView) {
    const span = document.createElement("span")
    span.className = `vp-alert-title vp-alert-title-${this.kind.toLowerCase()}`
    span.innerHTML = `${alertSvg(this.kind)}<span>${ALERT_LABELS[this.kind]}</span>`
    bindPreview(span, view)
    return span
  }
  ignoreEvent() {
    // Read-only: swallow clicks so the caret cannot peel the title back into `[!NOTE]` source.
    return this.readOnly
  }
}

class HeadingBreak extends WidgetType {
  toDOM() { return document.createElement("br") }
}

class RuleWidget extends WidgetType {
  eq(_other: RuleWidget) {
    return true
  }
  // Fixed height must match `.vp-hr` — unestimated HR padding desyncs CM coords
  // for every line below, so heading clicks land on the following blank line.
  get estimatedHeight() {
    return 16
  }
  toDOM(view: EditorView) {
    const rule = document.createElement("div")
    rule.className = "vp-hr"
    rule.setAttribute("aria-hidden", "true")
    bindPreview(rule, view)
    return rule
  }
  ignoreEvent() { return false }
}

class FrontWidget extends WidgetType {
  constructor(
    readonly text: string,
    readonly from = 0,
    readonly to = 0,
  ) {
    super()
  }
  eq(other: FrontWidget) {
    return other.text === this.text && other.from === this.from && other.to === this.to
  }
  toDOM() {
    const block = document.createElement("div")
    block.className = "vp-frontmatter"
    if (this.to > this.from) {
      block.dataset.mediaFrom = String(this.from)
      block.dataset.mediaTo = String(this.to)
    }
    const fields = readFrontMatter("---\n" + this.text + "\n---")
    const append = (parent: HTMLElement, name: string, text: string) => {
      const el = document.createElement("span")
      el.className = name
      el.textContent = text
      parent.append(el)
    }
    if (fields?.title) append(block, "vp-fm-title", fields.title)
    if (fields?.date || fields?.tags) {
      const meta = document.createElement("div")
      meta.className = "vp-fm-meta"
      if (fields.date) append(meta, "vp-fm-date", fields.date)
      for (const tag of splitTags(fields.tags)) {
        if (!useWorkspace.getState().root) {
          append(meta, "vp-fm-tag", "#" + tag)
          continue
        }
        const button = document.createElement("button")
        button.type = "button"
        button.className = "vp-fm-tag"
        button.textContent = "#" + tag
        button.addEventListener("mousedown", event => {
          event.preventDefault()
          event.stopPropagation()
        })
        button.addEventListener("click", event => {
          event.stopPropagation()
          const { root } = useWorkspace.getState()
          if (root) useWorkspace.setState(state => ({ ...visibleSidebarState(state), sidebarMode: "search" as const, searchQuery: tag }))
        })
        meta.append(button)
      }
      block.append(meta)
    }
    const extra = this.text.split("\n").filter(line => !/^(title|date|tags):/.test(line)).join("\n").trim()
    if (extra || !block.childElementCount) append(block, "vp-fm-extra", extra || "YAML")
    return block
  }
  ignoreEvent() {
    return false
  }
}

class TocWidget extends WidgetType {
  constructor(readonly headings: AnchoredHeading[]) { super() }
  eq(other: TocWidget) { return this.headings === other.headings }
  toDOM(view: EditorView) {
    const template = document.createElement("template")
    template.innerHTML = renderToc(this.headings)
    const nav = template.content.firstElementChild as HTMLElement
    nav.addEventListener("mousedown", (event) => {
      if (event.target instanceof Element && event.target.closest("a")) event.preventDefault()
    })
    nav.addEventListener("click", (event) => {
      const link = event.target instanceof Element ? event.target.closest("a") : null
      if (!link) return
      event.preventDefault()
      const heading = tocIndex(view.state.doc).headings.find(({ slug }) => link.getAttribute("href") === `#${slug}`)
      if (heading) {
        view.dispatch({ selection: { anchor: heading.pos }, effects: EditorView.scrollIntoView(heading.pos, { y: "center" }) })
        view.focus()
      }
    })
    return nav
  }
  ignoreEvent(event: Event) { return event.target instanceof Element && !!event.target.closest("a") }
}

type TocIndex = Pick<ReturnType<typeof parseOutline>, "headings" | "tocLines">
const tocCache = new WeakMap<EditorState["doc"], TocIndex>()
function tocIndex(doc: EditorState["doc"]): TocIndex {
  const cached = tocCache.get(doc)
  if (cached) return cached
  // Only allocate/parse the full text if there is a candidate marker.
  let index: TocIndex = { headings: [], tocLines: [] }
  for (const line of doc.iterLines()) {
    if (!isTocLine(line)) continue
    const { headings, tocLines } = parseOutline(doc.toString())
    index = { headings, tocLines }
    break
  }
  tocCache.set(doc, index)
  return index
}

function focusTableCell(cell: HTMLTableCellElement) {
  const wrap = cell.closest<HTMLElement>(".vp-table-wrap")
  if (wrap && wrap.scrollWidth > wrap.clientWidth) {
    const bounds = wrap.getBoundingClientRect()
    const rect = cell.getBoundingClientRect()
    if (rect.left < bounds.left || rect.width > bounds.width) wrap.scrollLeft += rect.left - bounds.left
    else if (rect.right > bounds.right) wrap.scrollLeft += rect.right - bounds.right
  }
  if (wrap && wrap.scrollHeight > wrap.clientHeight) {
    const bounds = wrap.getBoundingClientRect()
    const rect = cell.getBoundingClientRect()
    const top = bounds.top + (cell.closest("tbody") ? wrap.querySelector("thead")?.offsetHeight ?? 0 : 0)
    if (rect.top < top) wrap.scrollTop += rect.top - top
    else if (rect.bottom > bounds.bottom) wrap.scrollTop += rect.bottom - bounds.bottom
  }
  cell.focus({ preventScroll: true })
  const selection = window.getSelection()
  if (!selection) return
  const range = document.createRange()
  range.selectNodeContents(cell)
  range.collapse(false)
  selection.removeAllRanges()
  selection.addRange(range)
}

/** Keep scroll locked across table selection / edit-effect rebuilds. */
function dispatchTableStable(
  view: EditorView,
  spec: {
    selection?: { anchor: number; head?: number }
    effects?: ReturnType<typeof tableEditEffect.of> | ReturnType<typeof tableEditEffect.of>[]
  },
) {
  const top = view.scrollDOM.scrollTop
  view.dispatch({
    selection: spec.selection,
    effects: spec.effects,
    scrollIntoView: false,
  })
  if (Math.abs(view.scrollDOM.scrollTop - top) > 0.5) view.scrollDOM.scrollTop = top
  const selection = view.state.selection
  // Remeasure can still nudge the viewport after block widgets settle.
  view.requestMeasure({
    read: () => top,
    write: (value) => {
      if (view.state.selection !== selection || view.dom.classList.contains("is-typewriter")) return
      if (Math.abs(view.scrollDOM.scrollTop - value) > 0.5) view.scrollDOM.scrollTop = value
    },
  })
}

function renderInactiveCell(cell: HTMLTableCellElement, source: string, view: EditorView) {
  cell.removeAttribute("contenteditable")
  cell.classList.remove("is-editing")
  const html = renderTableCellHtml(source)
  if (!html.includes("<img ")) {
    cell.innerHTML = html
    return
  }
  // Keep relative URLs inert until the workspace grants access to the image.
  const template = document.createElement("template")
  template.innerHTML = html
  const resolve = view.state.facet(resolveImageAsyncFacet)
  const sync = view.state.facet(resolveImageFacet)
  for (const image of template.content.querySelectorAll("img")) {
    const raw = image.getAttribute("src") ?? ""
    image.removeAttribute("src")
    image.draggable = false
    if (!raw) continue
    reserveImage(view, image, sync(raw) || raw)
    const load = (path: string) => {
      void resolve(path).catch(() => "").then(url => {
        if (cell.contains(image)) image.src = url || sync(path) || path
      })
    }
    image.onload = () => view.requestMeasure()
    image.onerror = () => {
      const fallback = image.dataset.imageFallback
      delete image.dataset.imageFallback
      if (fallback) load(fallback)
      else view.requestMeasure()
    }
    load(raw)
  }
  cell.replaceChildren(template.content)
}

function syncTableEditing(
  wrap: HTMLElement,
  view: EditorView,
  spec: { from: number; source: string; editing: { row: number; col: number } | null; readOnly: boolean },
) {
  const parsed = parseTableSource(spec.source)
  if (!parsed) return null
  const canEdit = !spec.readOnly && !view.state.readOnly
  let focusCell: HTMLTableCellElement | null = null
  for (const element of wrap.querySelectorAll("th, td")) {
    if (!(element instanceof HTMLTableCellElement)) continue
    const row = Number(element.dataset.row ?? "0")
    const col = Number(element.dataset.col ?? "0")
    const raw = row === 0 ? parsed.header[col] ?? "" : parsed.rows[row - 1]?.[col] ?? ""
    const editing = canEdit && !!spec.editing && spec.editing.row === row && spec.editing.col === col
    const wasEditing = element.getAttribute("contenteditable") === "true"
    if (editing) {
      // Only seed markdown when entering edit — never clobber in-progress typing.
      if (!wasEditing) {
        element.textContent = raw.replace(/<br\s*\/?>/gi, "\n")
        element.classList.add("is-editing")
        element.setAttribute("contenteditable", "true")
        element.spellcheck = false
        focusCell = element
      }
    } else if (wasEditing || element.classList.contains("is-editing")) {
      renderInactiveCell(element, raw, view)
    }
  }
  return focusCell
}

// A click in the editor can clear tableEditField before the browser fires blur.
const commitTable = new WeakMap<HTMLElement, () => void>()

// A contenteditable cell owns its text until it is committed to CodeMirror.
export function commitPendingTable(view: EditorView) {
  const cell = view.contentDOM.querySelector<HTMLElement>(".vp-table-wrap .is-editing")
  const wrap = cell?.closest<HTMLElement>(".vp-table-wrap")
  if (!cell || !wrap) return
  const commit = commitTable.get(wrap)
  if (cell.dataset.composing) {
    return new Promise<void>(resolve => {
      cell.addEventListener("compositionend", () => queueMicrotask(() => {
        commit?.()
        resolve()
      }), { once: true })
    })
  }
  commit?.()
}

const tableThemes = new WeakMap<HTMLElement, MutationObserver>()

function refreshTableImages(wrap: HTMLElement, view: EditorView, parsed: NonNullable<ReturnType<typeof parseTableSource>>, themedOnly = false) {
  for (const cell of wrap.querySelectorAll<HTMLTableCellElement>("td:not(.is-editing), th:not(.is-editing)")) {
    if (!cell.querySelector("img")) continue
    const row = Number(cell.dataset.row)
    const col = Number(cell.dataset.col)
    const raw = (row ? parsed.rows[row - 1] : parsed.header)?.[col] ?? ""
    if (!themedOnly || /<picture\b/i.test(raw)) renderInactiveCell(cell, raw, view)
  }
}

class TableWidget extends WidgetType {
  destroy(dom: HTMLElement) {
    tableThemes.get(dom)?.disconnect()
    tableThemes.delete(dom)
  }
  constructor(
    readonly source: string,
    readonly from: number,
    readonly editing: { row: number; col: number } | null = null,
    readonly readOnly = false,
    readonly imageDirectory = "",
  ) {
    super()
  }
  get estimatedHeight() {
    // Header + body, excluding the Markdown delimiter.
    const rows = this.source.match(/\n/g)?.length ?? 1
    return rows * 40 + 8
  }
  eq(other: TableWidget) {
    return (
      other.source === this.source &&
      other.from === this.from &&
      other.editing?.row === this.editing?.row &&
      other.editing?.col === this.editing?.col &&
      other.imageDirectory === this.imageDirectory &&
      other.readOnly === this.readOnly
    )
  }
  // Reuse the DOM when only the editing cell changes — remounting jumps scroll.
  updateDOM(dom: HTMLElement, view: EditorView, previous: this) {
    // Event handlers close over the parsed cells and edit permissions.
    if (previous.from !== this.from || previous.source !== this.source || previous.readOnly !== this.readOnly) return false
    if (previous.imageDirectory !== this.imageDirectory) {
      const parsed = parseTableSource(this.source)
      if (parsed) refreshTableImages(dom, view, parsed)
      return true
    }
    const focusCell = syncTableEditing(dom, view, this)
    if (focusCell) queueMicrotask(() => {
      if (focusCell.isConnected) focusTableCell(focusCell)
    })
    return true
  }
  toDOM(view: EditorView) {
    const wrap = document.createElement("div")
    wrap.className = this.readOnly ? "vp-table-wrap is-readonly" : "vp-table-wrap"
    if (this.readOnly) wrap.tabIndex = -1
    wrap.dataset.tableFrom = String(this.from)
    const prefix = view.state.sliceDoc(view.state.doc.lineAt(this.from).from, this.from)
    if (prefix) {
      wrap.style.setProperty("--table-inset", `min(${prefix.replace(/\t/g, "    ").length}ch, 30%)`)
      if (prefix.includes(">")) wrap.classList.add("is-quoted")
    }
    const parsed = parseTableSource(this.source)
    if (!parsed) {
      wrap.textContent = this.source
      return wrap
    }
    const table = document.createElement("table")
    const head = document.createElement("thead")
    const body = document.createElement("tbody")
    const canEdit = !this.readOnly && !view.state.readOnly
    const paintRow = (cells: string[], rowIndex: number, section: HTMLElement) => {
      const row = document.createElement("tr")
      cells.forEach((cell, colIndex) => {
        const element = document.createElement(rowIndex === 0 ? "th" : "td")
        const size = tableCellSize(cell)
        if (size) element.dataset.cellSize = size
        element.dataset.row = String(rowIndex)
        element.dataset.col = String(colIndex)
        const align = parsed.aligns[colIndex] ?? "none"
        if (align !== "none") element.style.textAlign = align
        renderInactiveCell(element, cell, view)
        row.appendChild(element)
      })
      section.appendChild(row)
    }
    paintRow(parsed.header, 0, head)
    parsed.rows.forEach((cells, index) => paintRow(cells, index + 1, body))
    table.appendChild(head)
    if (body.childNodes.length) table.appendChild(body)
    wrap.appendChild(table)
    if (/<picture\b/i.test(this.source)) {
      const observer = new MutationObserver(() => refreshTableImages(table, view, parsed, true))
      observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] })
      tableThemes.set(wrap, observer)
    }

    const readCell = (cell: HTMLTableCellElement) => {
      const row = Number(cell.dataset.row ?? "0")
      const col = Number(cell.dataset.col ?? "0")
      return { row, col }
    }
    const selectCell = (row: number, col: number, edit: boolean) => {
      const pos = positionForTableCell(view.state, this.from, row, col)
      dispatchTableStable(view, {
        selection: { anchor: pos },
        effects: edit ? tableEditEffect.of({ from: this.from, row, col }) : tableEditEffect.of(null),
      })
    }
    const commitCell = (cell: HTMLTableCellElement, next: { row: number; col: number } | null = null) => {
      if (cell.getAttribute("contenteditable") !== "true") return
      const { row, col } = readCell(cell)
      const text = (cell.innerText ?? cell.textContent ?? "").replace(/\u00a0/g, " ").replace(/\r?\n/g, "<br>")
      const original = row === 0 ? parsed.header[col] ?? "" : parsed.rows[row - 1]?.[col] ?? ""
      renderInactiveCell(cell, original, view)
      const append = !!next && next.row > parsed.rows.length
      if (!append && text.trim() === original.trim().replace(/<br\s*\/?>/gi, "<br>")) {
        if (next) selectCell(next.row, next.col, true)
        else dispatchTableStable(view, { effects: tableEditEffect.of(null) })
        return
      }
      const top = view.scrollDOM.scrollTop
      const left = wrap.scrollLeft
      const vertical = wrap.scrollTop
      setCellValue(view, this.from, row, col, text, append)
      const rebuilt = view.contentDOM.querySelector<HTMLElement>('.vp-table-wrap[data-table-from="' + this.from + '"]')
      if (rebuilt) { rebuilt.scrollLeft = left; rebuilt.scrollTop = vertical }
      if (Math.abs(view.scrollDOM.scrollTop - top) > 0.5) view.scrollDOM.scrollTop = top
      if (next) {
        queueMicrotask(() => {
          const table = findTableAt(view.state, view.state.selection.main.head)
          if (!table || table.from !== this.from) return
          const from = table.from
          dispatchTableStable(view, { selection: { anchor: positionForTableCell(view.state, from, next.row, next.col) }, effects: tableEditEffect.of({ from, row: next.row, col: next.col }) })
        })
      } else {
        dispatchTableStable(view, { effects: tableEditEffect.of(null) })
      }
    }
    wrap.addEventListener("compositionstart", event => {
      if (event.target instanceof HTMLElement) event.target.dataset.composing = "true"
    })
    wrap.addEventListener("compositionend", event => {
      if (event.target instanceof HTMLElement) delete event.target.dataset.composing
    })
    if (canEdit) commitTable.set(wrap, () => {
      const active = wrap.querySelector<HTMLTableCellElement>(".is-editing")
      if (active) commitCell(active)
    })
    const maxCol = parsed.header.length - 1
    const maxRow = parsed.rows.length
    const stepCell = (row: number, col: number, delta: 1 | -1) => {
      let nextCol = col + delta
      let nextRow = row
      if (nextCol > maxCol) {
        nextCol = 0
        nextRow += 1
      } else if (nextCol < 0) {
        nextCol = maxCol
        nextRow -= 1
      }
      if (nextRow < 0) return null
      return { row: nextRow, col: nextCol }
    }

    wrap.addEventListener("mousedown", (event) => {
      if (event.button !== 0) return
      const target = event.target
      if (!(target instanceof Element)) return
      const cell = target.closest("th, td")
      if (!(cell instanceof HTMLTableCellElement) || !wrap.contains(cell)) return
      if (!canEdit) {
        // Preserve native text selection inside the read-only widget.
        event.stopPropagation()
        return
      }
      if (cell.getAttribute("contenteditable") === "true") return
      event.preventDefault()
      event.stopPropagation()
      // Keep formatted content visible on selection. Click again to edit its source.
      const plain = !cell.childElementCount
      const edit = plain || cell.classList.contains("is-cell-on") || event.detail > 1
      const current = wrap.querySelector("th[contenteditable='true'], td[contenteditable='true']")
      if (current instanceof HTMLTableCellElement) commitCell(current)
      const { row, col } = readCell(cell)
      selectCell(row, col, edit)
      // Hit-test after editing starts. Formatted text has different source offsets.
      if (plain && event.detail === 1) {
        const active = view.contentDOM.querySelector<HTMLTableCellElement>(".vp-table-wrap .is-editing")
        const caret = document.caretPositionFromPoint?.(event.clientX, event.clientY)
        if (active && caret && active.contains(caret.offsetNode)) {
          window.getSelection()?.collapse(caret.offsetNode, caret.offset)
        }
      }
    })
    wrap.addEventListener("paste", event => {
      if (!canEdit || !(event.target instanceof HTMLTableCellElement)) return
      const data = event.clipboardData
      if (!data) return
      const raw = clipboardText(data)
      const sheetHint = raw.includes("\t") || !!data.files?.length || data.types?.includes("text/tab-separated-values")
      const values = useWorkspace.getState().smartPaste
        ? clipboardTable(raw, data.getData("text/html"), sheetHint)?.values : null
      if (!raw && !values) return
      event.preventDefault()
      event.stopPropagation()
      if (!values) {
        document.execCommand("insertText", false, raw)
        return
      }
      const { row, col } = readCell(event.target)
      renderInactiveCell(event.target, row ? parsed.rows[row - 1]?.[col] ?? "" : parsed.header[col] ?? "", view)
      dispatchTableStable(view, { effects: tableEditEffect.of(null) })
      pasteCells(view, this.from, row, col, values)
    })
    wrap.addEventListener("keydown", (event) => {
      if (event.isComposing || event.keyCode === 229) return
      const target = event.target
      if (!(target instanceof HTMLTableCellElement) || target.getAttribute("contenteditable") !== "true") return
      const { row, col } = readCell(target)
      if (commandFor(event) === "pasteAsPlain") {
        event.preventDefault()
        void navigator.clipboard.readText().then(text => {
          if (target.isConnected && document.activeElement === target) document.execCommand("insertText", false, text)
        }).catch(() => { /* Clipboard permission may have been revoked. */ })
        return
      }
      if ((event.key === "ArrowUp" || event.key === "ArrowDown") &&
          !event.shiftKey && !event.altKey && !event.metaKey && !event.ctrlKey) {
        const down = event.key === "ArrowDown"
        const selection = window.getSelection()
        if (!selection?.isCollapsed || !selection.rangeCount) return
        // Leave multi-line cells only from their first/last visual line.
        const caret = selection.getRangeAt(0).getBoundingClientRect?.()
        const content = document.createRange()
        content.selectNodeContents(target)
        const bounds = content.getBoundingClientRect?.()
        if (caret?.height && bounds?.height &&
            (down ? bounds.bottom - caret.bottom : caret.top - bounds.top) > caret.height / 2) return
        event.preventDefault()
        event.stopPropagation()
        commitCell(target)
        view.focus()
        if (!moveCell(view, down ? 1 : -1, 0)) verticalBlock(view, down)
        return
      }
      if (event.key === "Enter" && event.shiftKey) {
        event.preventDefault()
        event.stopPropagation()
        document.execCommand("insertLineBreak")
        return
      }
      if (event.key === "Enter") {
        event.preventDefault()
        const next = row < maxRow ? { row: row + 1, col } : null
        commitCell(target, next)
        if (!next) view.focus()
        return
      }
      if (event.key === "Tab") {
        event.preventDefault()
        commitCell(target, stepCell(row, col, event.shiftKey ? -1 : 1))
        return
      }
      if (event.key === "Escape") {
        event.preventDefault()
        renderInactiveCell(target, row === 0 ? parsed.header[col] ?? "" : parsed.rows[row - 1]?.[col] ?? "", view)
        dispatchTableStable(view, { effects: tableEditEffect.of(null) })
        view.focus()
      }
    })
    wrap.addEventListener("focusout", (event) => {
      const cell = event.target
      if (!(cell instanceof HTMLTableCellElement) || cell.getAttribute("contenteditable") !== "true") return
      const next = event.relatedTarget
      if (next instanceof Node && wrap.contains(next)) return
      // Removal during CodeMirror reconciliation also fires focusout.
      // A detached cell must never dispatch a second editor update.
      queueMicrotask(() => {
        if (cell.isConnected && document.activeElement !== cell) commitCell(cell)
      })
    })

    const focusCell = syncTableEditing(wrap, view, this)
    if (focusCell) {
      queueMicrotask(() => {
        if (focusCell.isConnected) focusTableCell(focusCell)
      })
    }
    return wrap
  }
  ignoreEvent(event: Event) {
    const target = event.target
    if (event.type === "contextmenu") {
      return target instanceof Element && !!target.closest(".vp-table-wrap .is-editing")
    }
    return true
  }
}

class MathWidget extends WidgetType {
  constructor(
    readonly tex: string,
    readonly display: boolean,
    readonly from = 0,
    readonly to = 0,
  ) {
    super()
  }
  eq(other: MathWidget) {
    return (
      other.tex === this.tex &&
      other.display === this.display &&
      other.from === this.from &&
      other.to === this.to
    )
  }
  toDOM(view: EditorView) {
    const host = renderKatex(this.tex, this.display)
    host.dataset.tex = this.tex
    if (this.display && this.to > this.from) {
      host.dataset.mediaFrom = String(this.from)
      host.dataset.mediaTo = String(this.to)
    }
    bindPreview(host, view, this.from, this.to)
    return host
  }
  ignoreEvent() {
    return false
  }
}

class MermaidWidget extends WidgetType {
  constructor(
    readonly source: string,
    readonly from = 0,
    readonly to = 0,
  ) {
    super()
  }
  eq(other: MermaidWidget) {
    return other.source === this.source && other.from === this.from && other.to === this.to
  }
  toDOM(view: EditorView) {
    const host = document.createElement("div")
    if (this.to > this.from) {
      host.dataset.mediaFrom = String(this.from)
      host.dataset.mediaTo = String(this.to)
    }
    // Reserve the previous diagram height while Mermaid regenerates the SVG.
    const previous = diagramHeight.get(view)
    if (previous?.from === this.from) {
      host.style.boxSizing = "border-box"
      host.style.minHeight = previous.height + "px"
      diagramHeight.delete(view)
    }
    host.dataset.diagram = this.source
    void renderMermaid(this.source, host).then(() => {
      if (!host.isConnected) return
      host.style.removeProperty("min-height")
      view.requestMeasure()
    })
    bindPreview(host, view, this.from, this.to)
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

function insideCode(state: EditorState, from: number, to: number, fences: ReturnType<typeof findFences>): boolean {
  for (const fence of fences) {
    if (from >= fence.from && to <= fence.to) return true
  }
  let node: SyntaxNode | null = syntaxTree(state).resolveInner(from, 1)
  for (; node; node = node.parent) {
    if (node.name === "FencedCode" || node.name === "CodeBlock" || node.name === "InlineCode") {
      if (from >= node.from && to <= node.to) return true
    }
  }
  return false
}

/** Line-based fence chrome — syntax trees often truncate nested-language fences. */
function paintFenceChrome(
  state: EditorState,
  styles: StyleSpan[],
  lines: Map<number, Set<string>>,
  replaces: ReplaceSpan[],
  fences: ReturnType<typeof findFences>,
) {
  const doc = state.doc
  for (const fence of fences) {
    const startLine = doc.lineAt(fence.from)
    const endLine = doc.lineAt(Math.max(fence.from, fence.to - 1))
    if (endLine.number <= startLine.number) continue
    // Whole-fence widgets (mermaid/math) already replaced the span — skip chrome.
    if (replaces.some((span) => span.from <= fence.from && span.to >= fence.to)) continue

    const body = fenceBodyRange(doc, fence)
    if (!body) continue
    const contentStart = doc.lineAt(body.from).number
    const contentEnd = doc.lineAt(body.to).number
    const base = /^[ \t]*/.exec(startLine.text)![0]
    const indent = codeIndent(state, contentStart, contentEnd, base, fence.info)
    for (let line = contentStart; line <= contentEnd; line += 1) {
      const row = doc.line(line)
      const spaces = /^[ \t]+/.exec(row.text)?.[0]
      if (spaces) styles.push({ from: row.from, to: row.from + spaces.length,
        className: indent === "  " ? "vp-indent" : "vp-indent-wide" })
      // CodeMirror samples short, unmarked ASCII lines to measure prose.
      // Sampling a padded fence row resets the height map for the entire note.
      if (row.length <= 20 && /^[ -~]+$/.test(row.text)) {
        styles.push({ from: row.from, to: row.to, className: "vp-code-text" })
      }
      addLine(lines, row.from, "vp-code-line")
      if (line === contentStart) addLine(lines, doc.line(line).from, "vp-code-start")
      if (line === contentEnd) addLine(lines, doc.line(line).from, "vp-code-end")
    }

    // Reveal fence markers only for a caret on the marker itself.
    // Read-only keeps markers concealed so browsing never peels fences into source.
    // Only replace marker text (not the trailing newline). Eating the newline joins the
    // next source line onto the fence line and drops Decoration.line on the body head.
    const concealFence =
      endLine.number > startLine.number + 1 &&
      (isReadingOnly(state) ||
        (!selectionCovers(state, startLine.from, startLine.to + 1) &&
          !selectionCovers(state, endLine.from, endLine.to + 1)))
    if (concealFence) {
      addLine(lines, startLine.from, "vp-fence-marker")
      addLine(lines, endLine.from, "vp-fence-marker")
      replaces.push(hide(startLine.from, startLine.to))
      replaces.push(hide(endLine.from, endLine.to))
    }
  }
}

type Range = { from: number; to: number }
type ReplaceSpan = Range & { deco: Decoration }

export function frontMatter(state: EditorState): { from: number; to: number; inner: string } | null {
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

/** True when the editor (or workspace) is in read-only / reading mode. */
function isReadingOnly(state: EditorState): boolean {
  return state.readOnly || useWorkspace.getState().readOnlyMode
}

/** Reveal source only when an empty caret sits inside [from, to). Range drags never reveal. */
function selectionCovers(state: EditorState, from: number, to: number): boolean {
  if (to <= from) return false
  for (const range of state.selection.ranges) {
    // Non-empty selections must keep live preview stable, or mid-drag DOM
    // rebuilds jump the caret and the doc looks like source mode.
    if (!range.empty) continue
    if (range.head >= from && range.head < to) return true
  }
  return false
}

function listContentStart(state: EditorState, to: number) {
  const line = state.doc.lineAt(to)
  while (to < line.to && /[ \t]/.test(line.text[to - line.from])) to++
  return to
}

function withSpace(state: EditorState, to: number): number {
  return to < state.doc.length && state.doc.sliceString(to, to + 1) === " " ? to + 1 : to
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

class HeadingGap extends WidgetType {
  constructor(readonly classes: string) { super() }
  eq(other: HeadingGap) { return other.classes === this.classes }
  toDOM() {
    const gap = document.createElement("div")
    gap.className = this.classes
    gap.setAttribute("aria-hidden", "true")
    return gap
  }
}

function addLine(lines: Map<number, Set<string>>, pos: number, className: string) {
  const set = lines.get(pos) ?? new Set<string>()
  set.add(className)
  lines.set(pos, set)
}

// Text values are immutable. Caret movement can reuse both scans.
const fenceCache = new WeakMap<EditorState["doc"], ReturnType<typeof findFences>>()
const mathCache = new WeakMap<EditorState["doc"], ReturnType<typeof findMathRanges>>()

/** Cheap scan before allocating a full-doc string for math ranges. */
function docHasDollar(doc: EditorState["doc"]): boolean {
  for (const line of doc.iterLines()) {
    if (line.includes("$")) return true
  }
  return false
}

/** Highlight the caret cell without rebuilding table decorations. */
function paintTableFocus(view: EditorView) {
  const selection = view.state.selection.main
  const focus = selection.empty ? findTableAt(view.state, selection.head) : null
  const edit = view.state.field(tableEditField, false)
  for (const wrap of view.contentDOM.querySelectorAll(".vp-table-wrap")) {
    if (!(wrap instanceof HTMLElement)) continue
    const from = Number(wrap.dataset.tableFrom ?? "")
    const on = !!focus && from === focus.from
    // No whole-table border flash — only the active cell is marked.
    wrap.classList.remove("is-active")
    wrap.classList.toggle("is-media-on", on)
    wrap.classList.toggle("is-block-selected", !selection.empty && selection.from <= from &&
      selection.to >= (findTableAt(view.state, from)?.to ?? from))
    for (const cell of wrap.querySelectorAll("th, td")) {
      if (!(cell instanceof HTMLElement)) continue
      const row = Number(cell.dataset.row ?? "-1")
      const col = Number(cell.dataset.col ?? "-1")
      cell.classList.toggle("is-cell-on", on && focus.row === row && focus.col === col)
    }
    // Sync contenteditable without rebuilding the block widget (avoids scroll jumps).
    if (!Number.isFinite(from)) continue
    const source = view.state.doc.sliceString(
      from,
      findTableAt(view.state, from)?.to ?? from,
    )
    const focusCell = syncTableEditing(wrap, view, {
      from,
      source,
      editing: edit && edit.from === from ? { row: edit.row, col: edit.col } : null,
      readOnly: view.state.readOnly || useWorkspace.getState().readOnlyMode,
    })
    if (focusCell && document.activeElement !== focusCell) {
      focusTableCell(focusCell)
    }
  }
}

/** Keep block media bright in focus mode when the caret sits in its source range. */
function paintMediaFocus(view: EditorView) {
  const selection = view.state.selection.main
  const head = selection.head
  for (const node of view.contentDOM.querySelectorAll("[data-media-from]")) {
    if (!(node instanceof HTMLElement)) continue
    const from = Number(node.dataset.mediaFrom ?? "")
    const to = Number(node.dataset.mediaTo ?? "")
    const on = selection.empty && Number.isFinite(from) && Number.isFinite(to) && to > from && head >= from && head <= to
    node.classList.toggle("is-media-on", on)
    node.classList.toggle("is-block-selected", !selection.empty && selection.from <= from && selection.to >= to)
  }
}

function paintWidgetFocus(view: EditorView) {
  paintTableFocus(view)
  paintMediaFocus(view)
}

class TableFocusPainter {
  constructor(readonly view: EditorView) {
    paintWidgetFocus(view)
  }
  update(update: ViewUpdate) {
    // No cell or media can gain focus while a non-empty drag is extending.
    if (!update.docChanged && !update.viewportChanged && !update.geometryChanged &&
        update.selectionSet && !update.startState.selection.main.empty && !update.state.selection.main.empty) return
    if (update.docChanged || update.selectionSet || update.viewportChanged || update.geometryChanged) {
      paintWidgetFocus(update.view)
    } else if (update.transactions.some((transaction) => transaction.effects.some((effect) => effect.is(refreshLive) || effect.is(tableEditEffect)))) {
      paintWidgetFocus(update.view)
    }
  }
}

// Only typing the opening hashes starts a draft. Visiting a saved heading
// (including with Home or a mouse click) must not expand its prefix again.
const headingDraft = StateField.define<number | null>({
  create: () => null,
  update(previous, tr) {
    if (isReadingOnly(tr.state)) return null
    const { main, ranges } = tr.newSelection
    if (ranges.length !== 1) return null
    const line = tr.newDoc.lineAt(main.head)
    if (main.from < line.from || main.to > line.to) return null
    if (line.text.includes("<br>")) return null
    if (previous !== null && tr.changes.mapPos(previous) === line.from &&
        /^ {0,3}#{1,6}(?:[ \t]|$)/.test(line.text)) return line.from
    if (!tr.docChanged || !main.empty || tr.isUserEvent("input.paste") ||
        !/^ {0,3}#{1,6}$/.test(line.text.slice(0, main.head - line.from))) return null
    let typed = false
    tr.changes.iterChanges((_from, _to, _start, end, inserted) => {
      if (end === main.head && inserted.toString() === "#") typed = true
    })
    return typed ? line.from : null
  },
})

function build(state: EditorState): DecorationSet {
  // The completed tree can be newer than the snapshot held by this state.
  const tree = ensureSyntaxTree(state, state.doc.length, 80) ?? syntaxTree(state)
  const doc = state.doc
  const preview = state.facet(previewOptionsFacet)
  const readingOnly = isReadingOnly(state)
  const caret = state.field(mediaCaret)
  let openMedia: MediaEdit | undefined
  function editingMedia(from: number, to: number, includeEnd = false) {
    if (readingOnly || caret === null || !containsCaret(caret, from, to, includeEnd)) return false
    openMedia = { from, to, includeEnd }
    return true
  }
  let previousHtmlEnd = 0
  const replaces: ReplaceSpan[] = []
  const styles: StyleSpan[] = []
  const links: { from: number; to: number; href: string }[] = []
  const lines = new Map<number, Set<string>>()
  const numberWidths = new Map<number, number>()
  // Share a gap between adjacent headings. Never pad a CodeMirror text line.
  const gaps = new Map<number, Set<string>>()
  function headingSpacing(first: number, last: number, level: string) {
    if (first > 1) {
      const prev = doc.line(first - 1)
      const target = prev.text.trim() ? gaps : lines
      const pos = target === gaps ? doc.line(first).from : prev.from
      addLine(target, pos, "vp-before-heading")
      addLine(target, pos, `vp-before-h${level}`)
    }
    if (last < doc.lines) {
      const next = doc.line(last + 1)
      const target = next.text.trim() ? gaps : lines
      addLine(target, next.from, "vp-after-heading")
      addLine(target, next.from, `vp-after-h${level}`)
    }
  }
  const toc = tocIndex(doc)
  for (const number of toc.tocLines) {
    const line = doc.line(number)
    const editingMarker = state.selection.ranges.some((range) => range.empty && range.head > line.from && range.head <= line.to)
    // Only dissolve the TOC when the selection actually covers that marker line.
    if (!readingOnly && editingMarker) continue
    replaces.push({ from: line.from, to: line.to, deco: Decoration.replace({ widget: new TocWidget(toc.headings), block: true }) })
  }
  const matter = frontMatter(state)
  const matterConcealed =
    !!matter &&
    (readingOnly ||
      !selectionCovers(state, matter.from, matter.to))
  if (matter) {
    const start = doc.lineAt(matter.from).number
    const end = doc.lineAt(Math.max(matter.from, matter.to - 1)).number
    for (let line = start; line <= end; line += 1) addLine(lines, doc.line(line).from, "vp-fm")
    if (matterConcealed) {
      replaces.push({
        from: matter.from,
        to: matter.to,
        deco: Decoration.replace({ widget: new FrontWidget(matter.inner, matter.from, matter.to), block: true }),
      })
    }
  }
  for (const range of state.selection.ranges) {
    // The anchor stays fixed while dragging, even for select-all in large notes.
    addLine(lines, doc.lineAt(range.anchor).from, "vp-active")
  }

  const insideMatter = (from: number, to: number) => !!matter && from >= matter.from && to <= matter.to

  tree.iterate({
    enter(ref) {
      const node = ref.node
      if (node.name === "Document") return
      if (matterConcealed && insideMatter(node.from, node.to)) return false
      const concealedMatter = insideMatter(node.from, node.to)
      const active = selectionCovers(state, node.from, node.to)

      if (/^ATXHeading[1-6]$/.test(node.name) && !concealedMatter) {
        const headingLine = doc.lineAt(node.from)
        // Keep the whole draft in source layout until the caret leaves its line.
        if (!readingOnly && state.field(headingDraft) === headingLine.from) return false
        // A bare prefix is still being composed, even though CommonMark
        // already parses a single hash as an empty level-one heading.
        if (!readingOnly && /^#{1,6}[ \t]*$/.test(doc.sliceString(node.from, headingLine.to))) return false
        addLine(lines, headingLine.from, `vp-h${node.name.slice(-1)}`)
        if (node.parent?.name === "Document") {
          headingSpacing(headingLine.number, doc.lineAt(node.to).number, node.name.slice(-1))
        }
        const mark = node.getChild("HeaderMark")
        const textFrom = mark ? withSpace(state, mark.to) : node.from
        if (textFrom < node.to) styles.push({ from: textFrom, to: node.to, className: "vp-heading-face" })
      }
      if (/^SetextHeading[12]$/.test(node.name) && !concealedMatter) {
        const headingLine = doc.lineAt(node.from)
        addLine(lines, headingLine.from, `vp-h${node.name.slice(-1)}`)
        if (node.parent?.name === "Document") {
          headingSpacing(headingLine.number, doc.lineAt(node.to).number, node.name.slice(-1))
        }
        const textLine = doc.lineAt(node.from)
        if (textLine.from < textLine.to) styles.push({ from: textLine.from, to: textLine.to, className: "vp-heading-face" })
      }
      if (node.name === "HeaderMark" && !concealedMatter) {
        const parent = node.parent?.name ?? ""
        // Read-only never peels `#` / setext underlines back into source.
        if (parent.startsWith("ATX")) replaces.push(hide(node.from, withSpace(state, node.to)))
        if (
          parent.startsWith("Setext") &&
          node.parent &&
          // A lone "-" followed by a space can still be a Setext underline
          // until the first list character arrives. Keep its native IME caret.
          (readingOnly || !selectionCovers(state, node.parent.from, doc.lineAt(node.from).to + 1))
        ) {
          const line = doc.lineAt(node.from)
          // Keep the following line independent so it retains its spacing and caret.
          replaces.push(hide(line.from - 1, line.to))
        }
      }
      if ((node.name === "Emphasis" || node.name === "StrongEmphasis" || node.name === "Strikethrough" || node.name === "InlineCode") && !concealedMatter) {
        const marks = childMarks(node)
        const className = node.name === "Emphasis" ? "vp-em" : node.name === "StrongEmphasis" ? "vp-strong" : node.name === "Strikethrough" ? "vp-strike" : "vp-code"
        if (marks.length >= 2 && marks[0].to < marks[marks.length - 1].from) {
          styles.push({ from: marks[0].to, to: marks[marks.length - 1].from, className })
        }
        for (const mark of marks) {
          // Keep `**` / `*` / `~~` / `` ` `` concealed while reading.
          if (active && !readingOnly) styles.push({ from: mark.from, to: mark.to, className: "vp-syntax" })
          else replaces.push(hide(mark.from, mark.to))
        }
      }
      if (node.name === "Link") {
        const marks = node.getChildren("LinkMark")
        const label =
          marks.length >= 2 && marks[0].to < marks[1].from
            ? doc.sliceString(marks[0].to, marks[1].from)
            : ""
        // `[!NOTE]` etc. are alert titles, not links — avoid the underline/click chrome.
        const alertLabel = /^!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)$/i.test(label.trim())
        if (!alertLabel) {
          if (marks.length >= 2 && marks[0].to < marks[1].from) styles.push({ from: marks[0].to, to: marks[1].from, className: "vp-link" })
          const url = node.getChild("URL")
          if (url && marks.length >= 2 && marks[0].to < marks[1].from && !concealedMatter && (!active || readingOnly)) {
            const href = doc.sliceString(url.from, url.to).replace(/^<|>$/g, "")
            if (/^(?:#|(?!(?:[a-z][\w+.-]*:|\/\/))[^#]+\.(?:md|markdown)#)/i.test(href)) {
              links.push({ from: marks[0].to, to: marks[1].from, href })
            }
          }
          if (!active || readingOnly) {
            for (let child = node.firstChild; child; child = child.nextSibling) {
              if (child.name === "LinkMark" || child.name === "URL") replaces.push(hide(child.from, child.to))
            }
          }
        }
      }
      if (
        node.name === "Image" &&
        // Keep the insertion point immediately after the closing parenthesis editable.
        !editingMedia(node.from, node.to, true)
      ) {
        const marks = node.getChildren("LinkMark")
        const url = node.getChild("URL")
        const alt = marks.length >= 2 ? doc.sliceString(marks[0].to, marks[1].from).trim() : ""
        const raw = url ? doc.sliceString(url.from, url.to).trim() : ""
        const src = state.facet(resolveImageFacet)(raw)
        const resolveAsync = state.facet(resolveImageAsyncFacet)
        // Skip captions for Markdown images — badge rows look like Typora without alt dump.
        replaces.push({
          from: node.from,
          to: node.to,
          deco: Decoration.replace({
            widget: new ImageWidget(src, alt, undefined, false, false, resolveAsync, raw, node.from, node.to),
          }),
        })
        return false
      }
      // Only an explicit edit changes HTML layout, never a passing selection.
      if (node.name === "HTMLBlock" || node.name === "HTMLTag") {
        const html = doc.sliceString(node.from, node.to)
        if (!/^\s*</.test(html)) return
        if (/^<br\s*\/?>$/i.test(html) && /^(ATX|Setext)Heading/.test(node.parent?.name ?? "")) {
          replaces.push({ from: node.from, to: node.to, deco: Decoration.replace({ widget: new HeadingBreak() }) })
          return false
        }
        // A closing wrapper is structure, not an editable HTML card. Fold
        // its separator lines into one ordinary caret stop. If a previous
        // version appended text to the tag, keep that text visible.
        const closing = node.name === "HTMLBlock" && /^[ \t]*(?:<\/[a-z][\w:-]*\s*>[ \t]*)+/i.exec(html)
        if (closing && !html.slice(closing[0].length).trimStart().startsWith("<")) {
          const line = doc.lineAt(node.from)
          const end = node.from + closing[0].length
          const prev = line.number > 1 ? doc.line(line.number - 1) : null
          const next = line.number < doc.lines ? doc.line(line.number + 1) : null
          const from = prev && !prev.length ? prev.from : node.from
          const to = end === line.to && next && !next.length ? next.from : end
          replaces.push({ from, to, deco: Decoration.replace({ wrapperEnd: true }) })
          return false
        }
        if (node.name === "HTMLBlock") {
          const start = doc.lineAt(node.from).number
          if (previousHtmlEnd && start === previousHtmlEnd + 2 && !doc.line(start - 1).length) {
            addLine(lines, doc.line(start - 1).from, "vp-html-gap")
          }
          previousHtmlEnd = doc.lineAt(node.to - 1).number
        }
        const editingHtml = state.field(htmlEditField, false) as HtmlEdit | null
        const editing = !readingOnly && editingHtml && editingHtml.from === node.from && editingHtml.to === node.to
        if (editing) {
          const start = doc.lineAt(node.from).number
          const end = doc.lineAt(Math.max(node.from, node.to - 1)).number
          for (let line = start; line <= end; line += 1) {
            const from = doc.line(line).from
            addLine(lines, from, "vp-html-source")
            if (line === start) addLine(lines, from, "vp-html-source-start")
            if (line === end) addLine(lines, from, "vp-html-source-end")
          }
          return false
        }
        const resolveSync = state.facet(resolveImageFacet)
        const resolveAsync = state.facet(resolveImageAsyncFacet)
        replaces.push({
          from: node.from,
          to: node.to,
          deco: Decoration.replace({
            widget: new HtmlWidget(
              html,
              node.from,
              node.to,
              node.name === "HTMLBlock",
              resolveSync,
              resolveAsync,
              readingOnly,
              htmlImageResolveKey(html, resolveSync),
            ),
            block: node.name === "HTMLBlock",
          }),
        })
        return false
      }
      if (node.name === "TaskMarker") {
        if (!readingOnly && selectionCovers(state, node.from, node.to + 1)) {
          styles.push({ from: node.from, to: node.to, className: "vp-syntax" })
          return false
        }
        const marker = doc.sliceString(node.from, node.to)
        replaces.push({
          from: node.from,
          to: listContentStart(state, node.to),
          deco: Decoration.replace({ widget: new TaskWidget(/x/i.test(marker), node.from, readingOnly) }),
        })
        return false
      }
      if ((node.name === "BulletList" || node.name === "OrderedList") && !concealedMatter) {
        const start = doc.lineAt(node.from).number
        const end = doc.lineAt(Math.max(node.from, node.to - 1)).number
        let depth = 0
        for (let parent = node.parent; parent; parent = parent.parent) {
          if (parent.name === "BulletList" || parent.name === "OrderedList") depth += 1
        }
        const kind = node.name === "OrderedList" ? "vp-list-ol" : "vp-list-ul"
        for (let line = start; line <= end; line += 1) {
          const from = doc.line(line).from
          addLine(lines, from, "vp-list")
          addLine(lines, from, kind)
          if (depth > 0) addLine(lines, from, `vp-list-d${Math.min(depth, 3)}`)
        }
      }
      if (node.name === "Task" && !concealedMatter) {
        addLine(lines, doc.lineAt(node.from).from, "vp-list-task")
      }
      if (node.name === "ListMark") {
        const mark = doc.sliceString(node.from, node.to).trim()
        // The rendered list uses structural indentation. Keep source spaces
        // editable when the caret enters the prefix, and preserve quote marks.
        const start = doc.lineAt(node.from).from
        const plainPrefix = /^[ \t]*$/.test(doc.sliceString(start, node.from))
        const from = plainPrefix ? start : node.from
        const to = listContentStart(state, node.to)
        const numbered = /^\d+[.)]$/.test(mark)
        if (plainPrefix) {
          if (numbered && mark.length > 2) numberWidths.set(start, mark.length - 1)
          addLine(lines, start, numbered ? "vp-hang-number" : "vp-hang-bullet")
        }
        if (!readingOnly && selectionCovers(state, from, to)) {
          styles.push({ from, to, className: numbered ? "vp-number vp-number-source" : "vp-bullet-source" })
        } else {
          replaces.push({
            from, to,
            deco: Decoration.replace({ widget: numbered ? new NumberWidget(mark) : new BulletWidget() }),
          })
        }
      }
      if (node.name === "QuoteMark") {
        if (active && !readingOnly) styles.push({ from: node.from, to: node.to, className: "vp-quote-mark" })
        else replaces.push(hide(node.from, withSpace(state, node.to)))
      }
      if (node.name === "Blockquote") {
        const start = doc.lineAt(node.from).number
        const end = doc.lineAt(Math.max(node.from, node.to - 1)).number
        const alertKind = parseAlertKindFromQuotedLine(doc.line(start).text)
        for (let line = start; line <= end; line += 1) {
          const from = doc.line(line).from
          addLine(lines, from, "vp-quote")
          if (line === start && node.parent?.name === "Document") addLine(lines, from, "vp-quote-start")
          if (!alertKind) continue
          addLine(lines, from, "vp-alert")
          addLine(lines, from, `vp-alert-${alertKind.toLowerCase()}`)
          if (line === start) addLine(lines, from, "vp-alert-title-line")
        }
        // Keep alert titles rendered in read-only even under the caret, matching HR behavior.
        if (
          alertKind &&
          !editingMedia(node.from, node.to, true)
        ) {
          const titleLine = doc.line(start)
          const match = /^>(\s*)\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*$/i.exec(titleLine.text)
          if (match) {
            const bracketFrom = titleLine.from + match[0].indexOf("[")
            replaces.push({
              from: bracketFrom,
              to: titleLine.from + match[0].length,
              deco: Decoration.replace({ widget: new AlertTitleWidget(alertKind, readingOnly) }),
            })
          }
        }
      }
      // Keep HR rendered in read-only even when the caret sits on the line, so `---`
      // never reappears as editable source. In edit mode, reveal only under the caret.
      if (
        node.name === "HorizontalRule" &&
        !concealedMatter &&
        !editingMedia(doc.lineAt(node.from).from, doc.lineAt(node.from).to, true)
      ) {
        const line = doc.lineAt(node.from)
        // Leave the newline to CodeMirror so a following empty line owns
        // a real caret target, including after Enter at the end of a note.
        replaces.push({ from: line.from, to: line.to, deco: Decoration.replace({ widget: new RuleWidget(), block: true }) })
        return false
      }
      // Mermaid/math widgets only — ordinary fence chrome is painted via findFences
      // after the tree walk so nested-language fences aren't truncated by a partial tree.
      if (node.name === "FencedCode") {
        const startLine = doc.lineAt(node.from)
        const endLine = doc.lineAt(Math.max(node.from, node.to - 1))
        const info = fenceInfo(startLine.text)
        const diagram = info === "mermaid" && preview.mermaidDiagrams
        const math = preview.blockMath && ["math", "katex", "latex"].includes(info)
        if (endLine.number > startLine.number && (diagram || math) && !editingMedia(node.from, node.to, true)) {
          const body = fenceBody(doc, startLine.number, endLine.number)
          const widget = diagram
            ? new MermaidWidget(body, node.from, node.to)
            : new MathWidget(body.trim(), true, node.from, node.to)
          replaces.push({ from: node.from, to: node.to, deco: Decoration.replace({ widget, block: true }) })
          return false
        }
      }
      // Always keep the visual table in live mode (caret inside or range select).
      // Revealing raw pipes during selection made tables flicker into "source".
      // Cell edit chrome is painted by TableFocusPainter — keep editing out of eq()
      // so clicking cells does not remount the widget.
      if (node.name === "Table") {
        const to = tableEnd(doc, node.from, node.to)
        const line = doc.lineAt(node.from)
        const prefix = line.text.slice(0, node.from - line.from)
        replaces.push({
          from: /^[\s>]*$/.test(prefix) ? line.from : node.from,
          to,
          deco: Decoration.replace({
            widget: new TableWidget(
              doc.sliceString(node.from, to),
              node.from,
              null,
              readingOnly,
              state.facet(imageDirectoryFacet),
            ),
            block: true,
          }),
        })
        return false
      }
      return undefined
    },
  })

  let fences = fenceCache.get(doc)
  if (!fences) {
    fences = findFences(doc)
    fenceCache.set(doc, fences)
  }
  paintFenceChrome(state, styles, lines, replaces, fences)
  expandActiveBlocks(doc, lines)

  if (preview.inlineMath || preview.blockMath) {
    let math = mathCache.get(doc)
    if (!math) {
      math = docHasDollar(doc) ? findMathRanges(doc.toString()) : []
      mathCache.set(doc, math)
    }
    for (const range of math) {
      if (range.display ? !preview.blockMath : !preview.inlineMath) continue
      if (matter && range.from >= matter.from && range.to <= matter.to) continue
      if (insideCode(state, range.from, range.to, fences) || editingMedia(range.from, range.to, range.display)) continue
      replaces.push({
        from: range.from,
        to: range.to,
        deco: Decoration.replace({
          widget: new MathWidget(range.tex, range.display, range.from, range.to),
          block: range.display,
        }),
      })
    }
  }

  const accepted = takeReplaces(replaces)
  const painted = paintVisible(styles, accepted)
  const built = []
  for (const span of accepted) built.push(span.deco.range(span.from, span.to))
  for (const piece of painted) built.push(Decoration.mark({ class: piece.classes.join(" ") }).range(piece.from, piece.to))
  for (const link of links) built.push(Decoration.mark({
    tagName: "a", attributes: { href: link.href, "data-note-link": "" },
  }).range(link.from, link.to))
  for (const [from, classes] of gaps) {
    const widget = new HeadingGap("vp-heading-gap " + [...classes].join(" "))
    built.push(Decoration.widget({ widget, block: true, side: -1 }).range(from))
  }
  for (const [from, classes] of lines) {
    const digits = numberWidths.get(from)
    const attributes = digits ? { style: "--number-width: " + digits + "ch" } : undefined
    built.push(Decoration.line({ class: [...classes].join(" "), attributes }).range(from))
  }
  const result = trackWidgets(Decoration.set(built, true), accepted)
  if (openMedia) activeMedia.set(result, openMedia)
  return result
}

// Keep earlier editor states immutable. Only widgets with document offsets
// need new instances when a preceding plain paragraph changes length.
function shiftWidget(w: WidgetType, d: number): WidgetType {
  if (w instanceof TaskWidget) return new TaskWidget(w.checked, w.from + d, w.readOnly)
  if (w instanceof TableWidget) return new TableWidget(w.source, w.from + d, w.editing, w.readOnly, w.imageDirectory)
  if (w instanceof MathWidget) return new MathWidget(w.tex, w.display, w.from + d, w.to + d)
  if (w instanceof MermaidWidget) return new MermaidWidget(w.source, w.from + d, w.to + d)
  if (w instanceof FrontWidget) return new FrontWidget(w.text, w.from + d, w.to + d)
  if (w instanceof ImageWidget) return new ImageWidget(w.src, w.alt, w.width, w.center, w.caption, w.resolveAsync, w.rawSrc, w.from + d, w.to + d)
  if (w instanceof HtmlWidget) return new HtmlWidget(w.html, w.from + d, w.to + d, w.block, w.resolveSync, w.resolveAsync, w.readOnly, w.resolveKey)
  return w
}

const refreshLive = StateEffect.define<null>()

const liveField = StateField.define<DecorationSet>({
  create(state) {
    return safeBuild(state)
  },
  update(value, transaction) {
    if (transaction.state.facet(unformattedProse)) return Decoration.none
    // Preserve the composing DOM until the browser commits its candidate.
    if (transaction.isUserEvent("input.type.compose") && !transaction.reconfigured) {
      return value.map(transaction.changes)
    }
    if (!transaction.reconfigured && !transaction.effects.length && (transaction.docChanged || transaction.selection)) {
      const local = incrementalProse(transaction, value, shiftWidget)
      if (local) return local
    }
    if (
      transaction.docChanged ||
      transaction.reconfigured ||
      // tableEditEffect is painted in-place by TableFocusPainter — rebuilding the
      // block widget remounts the table and teleports scroll.
      transaction.effects.some((effect) => effect.is(refreshLive) || effect.is(htmlEditEffect) || effect.is(mediaIntent))
    ) {
      return safeBuild(transaction.state)
    }
    if (transaction.selection) {
      const prev = transaction.startState.selection
      const next = transaction.state.selection
      const prevDrag = prev.ranges.some((range) => !range.empty)
      const nextDrag = next.ranges.some((range) => !range.empty)
      if (transaction.startState.field(mediaCaret) !== transaction.state.field(mediaCaret) ||
          transaction.startState.field(htmlEditField, false) !== transaction.state.field(htmlEditField, false)) {
        return safeBuild(transaction.state)
      }
      // Keep the same widgets and line boxes throughout a pointer drag.
      if (nextDrag && (prevDrag || transaction.isUserEvent("select.pointer") ||
          prev.main.anchor === next.main.anchor)) return value
      return prev.eq(next) ? value : safeBuild(transaction.state)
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
    if (update.view.composing || tree === this.tree || update.docChanged || update.transactions.some((transaction) => transaction.effects.some((effect) => effect.is(refreshLive)))) {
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
  if (state.facet(unformattedProse)) return Decoration.none
  try {
    return build(state)
  } catch (error) {
    console.error(error)
    return Decoration.none
  }
}

const tocTheme = EditorView.baseTheme({
  ".vp-toc": { padding: ".2em 0 .35em", whiteSpace: "normal", lineHeight: "1.45" },
  ".vp-toc ul": { margin: "0.12em 0", paddingInlineStart: "1.25em" },
  ".vp-toc li": { margin: "0.08em 0" },
  ".vp-toc a, a[data-note-link]": {
    color: "var(--link)",
    cursor: "pointer",
    textDecoration: "none",
    borderBottom: "1px solid color-mix(in srgb, var(--link) 28%, transparent)",
  },
})

export function openSource(view: EditorView) {
  return view.state.field(htmlEditField, false) ?? activeMedia.get(view.state.field(liveField))
}

function closePreview(view: EditorView) {
  if (view.composing || !openSource(view)) return false
  view.dispatch({ effects: [htmlEditEffect.of(null), mediaIntent.of(null), view.scrollSnapshot()] })
  return true
}

// A single empty separator is rendered as spacing in live mode. Keep
// explicit blank paragraphs, source edits, and fenced code addressable.
function isProseGap(state: EditorState, pos: number) {
  const {doc} = state
  const line = doc.lineAt(pos)
  if (line.length || line.number === 1 || line.number === doc.lines) return false
  if (!doc.line(line.number-1).length || !doc.line(line.number+1).length) return false
  if (pos <= (frontMatter(state)?.to ?? -1)) return false
  return syntaxTree(state).resolve(pos,1).name === "Document"
}

// Keep pointer/keyboard selections outside folded closing tags. The
// endpoints represent the blank lines before and after the wrapper.
const guardBlockBoundaries = EditorState.transactionFilter.of(tr => {
  const state = tr.startState
  const decorations = state.field(liveField, false)
  if (!decorations || tr.reconfigured || state.selection.ranges.length !== 1) return tr
  if (!tr.docChanged) {
    if (!tr.selection?.main.empty || tr.selection.ranges.length !== 1) return tr
    const pos = tr.selection.main.head
    let anchor = pos
    if (tr.isUserEvent("select") && state.selection.main.empty && isProseGap(state,pos)) {
      if (tr.isUserEvent("select.pointer")) return tr.startState.selection.main.head === pos ? tr : []
      anchor += pos > state.selection.main.head ? 1 : -1
    }
    decorations.between(pos, pos, (from, to, deco) => {
      if (deco.spec.wrapperEnd && pos > from && pos < to) {
        anchor = pos >= state.selection.main.head ? to : from
      }
    })
    return anchor === pos ? tr : [tr, { selection: { anchor }, sequential: true }]
  }

  const { head, empty } = state.selection.main
  if (!empty || !(tr.isUserEvent("input") || tr.isUserEvent("delete"))) return tr
  const line = state.doc.lineAt(head)
  if (line.length && !/^\s*<\//.test(line.text) && !tr.isUserEvent("delete")) return tr
  let prefix = "", protect = false, redirect = -1
  tr.changes.iterChanges((a, b, _c, _d, inserted) => {
    if (a !== b && tr.isUserEvent("delete")) {
      decorations.between(a, b, (from, to, deco) => {
        if (deco.spec.wrapperEnd && from < b && to > a) protect = true
      })
      return
    }
    if (a !== head || b !== head || !inserted.length || !inserted.line(1).length) return
    // A single final newline still allows lazy continuation of lists and quotes.
    // Only separate them once the user actually types a new paragraph.
    if (head === state.doc.length && !line.length && line.number > 1) {
      const prev = state.doc.line(line.number - 1)
      if (prev.length && !prev.text.endsWith("  ") && !prev.text.endsWith("\\")) {
        let node = syntaxTree(state).resolve(prev.to, -1)
        while (node.parent && node.parent.name !== "Document") node = node.parent
        if (["Blockquote", "BulletList", "OrderedList"].includes(node.name)) prefix = "\n"
      }
    }
    // GFM accepts plain text as a table row. Keep one separator between
    // the table (or a closing HTML block) and the newly typed paragraph.
    decorations.between(Math.max(0, head - 1), head, (from, to, deco) => {
      if (deco.spec.widget instanceof TableWidget && to === head - 1) prefix = "\n"
      if (!deco.spec.wrapperEnd) return
      // Session restore can set a caret inside the source range in the same
      // transaction as opening a document, bypassing selection-only guards.
      if (head > from && head < to) {
        redirect = to
        prefix = state.doc.lineAt(to).length ? "\n\n" : "\n"
      }
      if (head === to && !line.length) prefix = "\n"
      if (head === to && line.length && head === line.to) prefix = "\n\n"
    })
  })
  if (protect) return []
  if (redirect >= 0) {
    const length = tr.newDoc.length - state.doc.length
    const insert = prefix + tr.newDoc.sliceString(head, head + length)
    return { changes: { from: redirect, insert }, selection: { anchor: redirect + insert.length },
      userEvent: tr.isUserEvent("input.paste") ? "input.paste" : "input.type", scrollIntoView: true }
  }
  return prefix ? [tr, { sequential: true, changes: { from: head, insert: prefix } }] : tr
})

// CodeMirror skips block widgets during vertical motion. Stop on a rule
// when leaving the adjacent visual line, without stealing wrapped-line moves.
function enterRule(view: EditorView, down: boolean) {
  const { state } = view
  const range = state.selection.main
  if (!range.empty || state.selection.ranges.length !== 1 || view.composing || isReadingOnly(state)) return false
  const line = state.doc.lineAt(range.head)
  const target = line.number + (down ? 1 : -1)
  if (target < 1 || target > state.doc.lines) return false
  const next = state.doc.line(target)
  if (!/^ {0,3}[-*_]/.test(next.text)) return false
  let rule = false
  state.field(liveField).between(next.from, next.to, (from, _, deco) => {
    if (from === next.from && deco.spec.widget instanceof RuleWidget) rule = true
  })
  if (!rule) return false
  if (line.length) {
    const edge = view.moveToLineBoundary(range, down, true)
    if (down ? edge.head < line.to : edge.head > line.from) return false
  }
  view.dispatch({ selection: { anchor: next.to }, effects: mediaIntent.of(next.to), userEvent: "select", scrollIntoView: true })
  return true
}

function protectBlock(view: EditorView, backward: boolean) {
  const { state } = view
  const range = state.selection.main
  if (view.composing || isReadingOnly(state) || !range.empty || state.selection.ranges.length !== 1) return false
  const pos = range.head
  let target: { from: number; to: number; rule: boolean } | undefined
  state.field(liveField).between(Math.max(0, pos - 1), Math.min(state.doc.length, pos + 1), (from, to, deco) => {
    const widget = deco.spec.widget
    if (!(widget instanceof RuleWidget || widget instanceof ImageWidget || widget instanceof TableWidget)) return
    if (backward ? to === pos || (to === pos - 1 && state.sliceDoc(to, pos) === "\n")
                 : from === pos || (from === pos + 1 && state.sliceDoc(pos, from) === "\n")) {
      target = { from, to, rule: widget instanceof RuleWidget }
    }
  })
  if (!target) return false
  const { from, to, rule } = target
  if (rule) view.dispatch({ selection: { anchor: to }, effects: mediaIntent.of(to) })
  else view.dispatch({ selection: { anchor: from, head: to }, scrollIntoView: true })
  return true
}

function selectedCell(view: EditorView) {
  const { state } = view
  if (view.composing || isReadingOnly(state) || !state.selection.main.empty ||
      state.selection.ranges.length !== 1 || state.field(tableEditField)) return null
  const table = findTableAt(state, state.selection.main.head)
  return table && view.contentDOM.querySelector('[data-table-from="' + table.from + '"]') ? table : null
}

function cellKey(view: EditorView, edit: boolean) {
  const table = selectedCell(view)
  if (!table) return false
  const { from, row, col } = table
  if (edit) view.dispatch({ effects: tableEditEffect.of({ from, row, col }) })
  else setCellValue(view, from, row, col, "")
  return true
}

function moveCell(view: EditorView, dy: number, dx: number) {
  const { state } = view
  const table = selectedCell(view)
  if (!table) return false
  const row = table.row + dy, col = table.col + dx
  if (row < 0 || row > table.rows.length || col < 0 || col >= table.header.length) return false
  view.dispatch({ selection: { anchor: positionForTableCell(state, table.from, row, col) }, userEvent: "select" })
  view.contentDOM.querySelector<HTMLElement>(".vp-table-wrap .is-cell-on")?.scrollIntoView?.({ block: "nearest", inline: "nearest" })
  return true
}

// Use the existing bottom padding as a writing target, including after block
// widgets. Opening, scrolling and saving a document must leave its EOF intact.
function focusTrailingLine(view: EditorView, event: MouseEvent) {
  const { state, contentDOM } = view
  if (event.target !== contentDOM || event.ctrlKey || event.metaKey || event.altKey ||
      state.readOnly || isReadingOnly(state) || view.viewport.to !== state.doc.length) return false
  const last = contentDOM.lastElementChild
  if (!last || event.clientY < last.getBoundingClientRect().bottom) return false
  event.preventDefault()
  commitPendingTable(view)
  return enterTrailingLine(view)
}

function enterTrailingLine(view: EditorView) {
  const { state } = view
  const line = state.doc.line(state.doc.lines)
  const insert = line.text.trim() ? "\n\n" : ""
  view.dispatch({
    changes: insert ? { from: line.to, insert } : undefined,
    selection: { anchor: line.to + insert.length },
    annotations: insert ? isolateHistory.of("full") : undefined,
    userEvent: insert ? "input" : "select.pointer",
    scrollIntoView: true,
  })
  view.focus()
  return true
}

// Keep native vertical motion within wrapped lines. Cross the hidden separators
// only once the caret reaches the visual edge of the current block.
function verticalBlock(view: EditorView, down: boolean) {
  const { state } = view
  const { doc, selection } = state
  const range = selection.main
  if (view.composing || isReadingOnly(state) || !range.empty || selection.ranges.length !== 1 ||
      state.field(tableEditField)) return false
  const line = doc.lineAt(range.head)
  const cell = selectedCell(view)
  if (!cell) {
    // Folded Markdown prefixes put the visible line start after the source start.
    const start = down || inCode(state, line.from) ? line.from : textStart(state, line.number)
    if (down ? range.head < line.to : range.head > start) {
      const boundary = view.moveToLineBoundary(range, down, true)
      if (down ? boundary.head < line.to : boundary.head > start) return false
    }
  }
  const step = down ? 1 : -1
  const folds = foldedRanges(state)
  let edge = cell ? (down ? cell.to : cell.from) : (down ? line.to : line.from)
  if (down) folds.between(edge, edge, (from, to) => {
    if (from === line.to) edge = Math.max(edge, to)
  })
  let n = doc.lineAt(edge).number + step
  const hiddenFence = (number: number) => {
    if (number < 1 || number > doc.lines) return false
    const pos = doc.line(number).from
    let hidden = false
    state.field(liveField).between(pos, pos, (_, __, deco) => {
      if (deco.spec.class?.includes("vp-fence-marker")) hidden = true
    })
    return hidden
  }
  const leavingCode = hiddenFence(n)
  if (leavingCode) n += step
  if (n > doc.lines) return !!doc.line(doc.lines).text.trim() && enterTrailingLine(view)
  if (n < 1) return leavingCode || !!cell
  const tailGap = n === doc.lines - 1 && n > 1 && !doc.line(n).length &&
    !doc.line(doc.lines).length && !!doc.line(n - 1).length && !inCode(state, doc.line(n).from)
  const gap = tailGap || isProseGap(state, doc.line(n).from)
  if (gap) n += step
  if (!down && folds.size) {
    const end = doc.line(n).to
    let heading = end
    folds.between(end, end, (from, to) => {
      if (to === end) heading = Math.min(heading, from)
    })
    if (heading < end) {
      view.dispatch({ selection: { anchor: heading }, userEvent: "select", scrollIntoView: true })
      return true
    }
  }
  const enteringCode = hiddenFence(n)
  if (enteringCode) n += step
  if (n < 1 || n > doc.lines) return false
  const target = doc.line(n)
  if (!gap && !enteringCode && !leavingCode && !cell && edge <= line.to && !(down && n === doc.lines && !target.length)) return false
  const anchor = !down ? target.to : enteringCode ? target.from : textStart(state, n)
  view.dispatch({ selection: { anchor }, userEvent: "select", scrollIntoView: true })
  return true
}

export function livePreview() {
  const noteLink = (event: MouseEvent) => event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[data-note-link]") : null
  return [
    headingDraft,
    mediaCaret,
    liveField,
    guardBlockBoundaries,
    Prec.highest(keymap.of([
      { key: "Enter", run: view => cellKey(view, true) },
      { key: "Shift-Enter", run: view => cellKey(view, true) },
      { key: "Backspace", run: view => cellKey(view, false) },
      { key: "Delete", run: view => cellKey(view, false) },
    ])),
    EditorView.domEventHandlers({
      mousedown(event,view) {
        if (event.button || event.shiftKey || view.composing || !(event.target instanceof Element)) return false
        if (focusTrailingLine(view, event)) return true
        const line=event.target.closest<HTMLElement>(".cm-line")
        if (!line || line.textContent || !isProseGap(view.state,view.posAtDOM(line))) return false
        event.preventDefault()
        return true
      },
    }),
    tocTheme,
    EditorView.mouseSelectionStyle.of((view, down) => {
      if (down.button || down.shiftKey || down.ctrlKey || down.metaKey || down.altKey) return null
      const root = down.target instanceof Element && down.target.closest<HTMLElement>("[data-preview-source]")
      if (!root || isReadingOnly(view.state)) return null
      let anchor = view.posAtDOM(root)
      let end = Number(root.dataset.mediaTo) || anchor
      return {
        get(event) {
          if (!draggedPreviews.has(root) && Math.hypot(event.clientX - down.clientX, event.clientY - down.clientY) <= dragThreshold) {
            return view.state.selection
          }
          draggedPreviews.add(root)
          const head = view.posAtCoords({ x: event.clientX, y: event.clientY }, false)
          return EditorSelection.single(head < anchor ? end : anchor, head)
        },
        update(update) {
          if (!update.docChanged) return
          anchor = update.changes.mapPos(anchor)
          end = update.changes.mapPos(end)
        },
      }
    }),
    EditorView.domEventObservers({
      mousedown(event, view) {
        const source = openSource(view)
        if (!source || event.button || event.shiftKey || view.composing) return
        if (event.target instanceof Element && event.target.closest("[data-preview-source], a, button, input")) return
        const pos = view.posAtCoords({ x: event.clientX, y: event.clientY })
        if (pos !== null && pos > source.to) pinLine(view, pos)
      },
      compositionend(_event, view) {
        queueMicrotask(() => {
          if (!view.dom.isConnected || !view.state.field(liveField, false)) return
          if (!view.hasFocus && closePreview(view)) return
          view.dispatch({ effects: refreshLive.of(null) })
        })
      },
      blur(_event, view) {
        closePreview(view)
      },
    }),
    ViewPlugin.define((view) => {
      // Some controls prevent the default focus change on pointerdown.
      const doc = view.dom.ownerDocument
      const closeOutside = (event: PointerEvent) => {
        if (event.target instanceof Element && event.target.closest(".body-tools")) return
        const editing = doc.activeElement?.closest<HTMLElement>(".vp-table-wrap")
        if (editing && view.contentDOM.contains(editing) && !event.composedPath().includes(editing)) {
          void commitPendingTable(view)
        }
        if (!event.composedPath().includes(view.contentDOM)) {
          closePreview(view)
        }
      }
      doc.addEventListener("pointerdown", closeOutside, true)
      return { destroy: () => doc.removeEventListener("pointerdown", closeOutside, true) }
    }),
    ViewPlugin.fromClass(TreeWatcher),
    ViewPlugin.fromClass(TableFocusPainter),
    keymap.of([
      { key: "Backspace", run: view => protectBlock(view, true) },
      { key: "Delete", run: view => protectBlock(view, false) },
      { key: "ArrowLeft", run: view => moveCell(view, 0, -1) },
      { key: "ArrowRight", run: view => moveCell(view, 0, 1) },
      { key: "ArrowUp", run: view => moveCell(view, -1, 0) || enterRule(view, false) || verticalBlock(view, false) },
      { key: "ArrowDown", run: view => moveCell(view, 1, 0) || enterRule(view, true) || verticalBlock(view, true) },
      {
        key: "Escape",
        run: closePreview,
      },
    ]),
    EditorView.domEventHandlers({
      mousedown(event) {
        if (event.button !== 0 || !noteLink(event)) return false
        event.preventDefault()
        return true
      },
      click(event) {
        const link = noteLink(event)
        if (!link) return false
        event.preventDefault()
        editorBridge.onLink(link.getAttribute("href")!)
        return true
      },
    }),
  ]
}
