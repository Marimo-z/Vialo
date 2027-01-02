import { isolateHistory } from "@codemirror/commands"
import { codeFolding, foldEffect, foldedRanges, syntaxTree, unfoldEffect } from "@codemirror/language"
import { EditorView, ViewPlugin, type ViewUpdate } from "@codemirror/view"
import { t, type Key } from "../../shared/i18n"
import { editorBridge } from "./bridge"
import { commitPendingTable, frontMatter } from "./livePreview"
import { headingMenu, lineActions, markerBox } from "./headingMenu"
import { parseOutline } from "./outline"
import { blockAt, moveBlock, type Block } from "./bodyBlocks"
import { mediaControls, mediaSelector, DraftPreview } from "./bodyMedia"
import { Overlay, clamp, label, type Item } from "./bodyOverlay"
import { tableControls } from "./bodyTable"
import "./bodyTools.css"

const levels: [Key, string][] = [
  ["paragraph", ""],
  ["heading1", "# "],
  ["heading2", "## "],
  ["heading3", "### "],
  ["heading4", "#### "],
  ["heading5", "##### "],
  ["heading6", "###### "],
]
const otherFormats: [Key, string][] = [
  ["quote", "> "],
  ["bulletList", "- "],
  ["orderedList", "1. "],
  ["taskList", "- [ ] "],
]

// Pixels per second. Scale the edge zone down for short split panes.
export function edgeSpeed(y: number, top: number, bottom: number) {
  const zone = Math.min(64, (bottom - top) / 4)
  if (zone <= 0) return 0
  const distance = Math.min(y - top, bottom - y)
  if (distance >= zone) return 0
  const strength = clamp(1 - distance / zone, 1)
  return (y < (top + bottom) / 2 ? -1 : 1) * 1200 * strength ** 2
}

class BodyTools {
  private blockPointer?: PointerEvent
  private frame?: number
  private lastFrame = 0
  private remainder = 0
  ui = new Overlay()
  preview = new DraftPreview()
  events = new AbortController()
  source?: HTMLElement
  tableHover?: (cell: HTMLElement) => void
  pinned = false
  timer?: number
  committing = false
  offset = 0
  constructor(readonly view: EditorView) {
    const opts = { signal: this.events.signal }
    const capture = { ...opts, capture: true }
    const ui = this.ui
    const clear = () => this.clear()
    document.addEventListener(
      "pointermove",
      (e) => {
        if (ui.drag) return ui.move(e)
        if (ui.root.contains(e.target as Node)) {
          clearTimeout(this.timer)
          return
        }
        if (this.pinned && !ui.root.childElementCount) this.clear()
        if (ui.menu || this.pinned || e.buttons || view.composing || view.plugin(headingMenu)?.menu) return
        if (
          this.tableHover &&
          e.target instanceof Element &&
          this.source?.contains(e.target) &&
          !e.target.closest("[data-col]")
        ) {
          clearTimeout(this.timer)
          return
        }
        // Keep the pointer path across the small visual gap live, even when
        // the gap belongs to the next CodeMirror line.
        if (this.source && !this.source.contains(e.target as Node)) {
          for (const control of ui.root.children) {
            const r = control.getBoundingClientRect()
            if (
              e.clientX >= r.left - 5 &&
              e.clientX <= r.right + 5 &&
              e.clientY >= r.top - 5 &&
              e.clientY <= r.bottom + 5
            ) {
              clearTimeout(this.timer)
              return
            }
          }
        }
        if (
          e.target instanceof Element &&
          view.contentDOM.contains(e.target) &&
          e.target.closest(mediaSelector + ",.cm-line,[data-col]")
        ) {
          clearTimeout(this.timer)
          this.inspect(e.target as HTMLElement, false)
        } else if (this.source) {
          clearTimeout(this.timer)
          this.timer = window.setTimeout(() => {
            if (!ui.drag && !ui.menu && !this.pinned) clear()
          }, 160)
        }
      },
      opts,
    )
    document.addEventListener(
      "pointerup",
      (e) => {
        const moved = ui.drag?.moved
        ui.up(e)
        if (moved) this.clear()
      },
      opts,
    )
    document.addEventListener("pointercancel", clear, opts)
    document.addEventListener(
      "pointerdown",
      (e) => {
        if (!ui.root.contains(e.target as Node)) {
          if (!this.source?.contains(e.target as Node) || ui.menu) clear()
          return
        }
        if (view.composing || view.contentDOM.querySelector("[data-composing]")) {
          e.stopPropagation()
          e.preventDefault()
          clear()
          return
        }
        this.committing = true
        try {
          void commitPendingTable(view)
        } finally {
          this.committing = false
        }
      },
      capture,
    )
    view.contentDOM.addEventListener(
      "vialo-select",
      (e) => {
        if (e.target instanceof HTMLElement && e.target.matches(mediaSelector) && this.inspect(e.target, true))
          e.preventDefault()
      },
      opts,
    )
    view.contentDOM.addEventListener("dblclick", clear, opts)
    document.addEventListener(
      "keydown",
      (e) => {
        if (e.target instanceof Element && e.target.closest("dialog")) return
        if (e.key === "Escape" && (ui.menu || ui.drag || this.pinned) && !e.isComposing && !view.plugin(headingMenu)?.menu) {
          const focus = !!ui.menu
          clear()
          if (focus) view.focus()
          e.stopPropagation()
          e.preventDefault()
        }
      },
      capture,
    )
    view.scrollDOM.addEventListener("scroll", () => {
      // Scrolling changes the drop target even with the mouse held still.
      if (this.blockPointer && ui.drag?.moved) ui.move(this.blockPointer)
      else clear()
    }, capture)
    window.addEventListener("blur", clear, opts)
    window.addEventListener("resize", clear, opts)
  }
  clear() {
    this.blockPointer = undefined
    this.stopScroll()
    clearTimeout(this.timer)
    this.pinned = false
    this.source = undefined
    this.tableHover = undefined
    this.ui.reset()
  }
  update(u: ViewUpdate) {
    if (this.committing) {
      if (u.docChanged && this.source?.matches(".vp-link," + mediaSelector)) this.clear()
      this.offset = u.changes.mapPos(this.offset, -1)
      return
    }
    this.preview.update(u.view)
    if (u.docChanged || u.state.readOnly !== u.startState.readOnly || (u.selectionSet && this.pinned)) return this.clear()
    const badge = this.ui.root.querySelector<HTMLButtonElement>(".bt-heading-fold")
    if (badge && foldedRanges(u.startState) !== foldedRanges(u.state)) this.syncFoldButton(badge, this.offset)
    if (u.geometryChanged && !this.ui.drag && !this.ui.menu && !this.pinned) {
      if (!badge) return this.clear()
      // Folding changes the document height, but the button must stay clickable
      // for a second click when its heading hasn't moved.
      u.view.requestMeasure({
        key: badge,
        read: view => {
          if (!badge.isConnected) return false
          const dom = view.domAtPos(this.offset).node
          const row = (dom instanceof Element ? dom : dom.parentElement)?.closest<HTMLElement>("[data-line-level]")
          if (!row) return false
          const rect = markerBox(row)
          const button = badge.getBoundingClientRect()
          const pane = view.scrollDOM.getBoundingClientRect()
          return button.top >= pane.top && button.bottom <= pane.bottom &&
            Math.abs(rect.left - button.left - 54) < 2 && Math.abs(rect.top + rect.height / 2 - button.top - 11) < 2
        },
        write: aligned => { if (!aligned && badge.isConnected) this.clear() },
      })
    }
  }
  destroy() {
    this.preview.destroy()
    this.events.abort()
    this.clear()
    this.ui.root.remove()
  }
  write = (from: number, to: number, insert: string, anchor = from + insert.length) => {
    const v = this.view
    this.clear()
    if (v.state.readOnly || v.composing) return
    v.dispatch({ changes: { from, to, insert }, selection: { anchor }, annotations: isolateHistory.of("full") })
    v.focus()
  }
  inspect(target: HTMLElement, selected: boolean) {
    const { view: v, ui } = this
    const cell = target.closest<HTMLElement>("[data-row][data-col]")
    const wrap = cell?.closest<HTMLElement>(".vp-table-wrap")
    const media = target.closest<HTMLElement>(mediaSelector)
    const link = target.closest<HTMLElement>(".vp-link")
    let line = target.closest<HTMLElement>(".cm-line")
    if (line && !cell && !media && !link) {
      // Keep one stable anchor per block, including wrapped text and list continuations.
      const group = line.matches(".vp-code-line")
        ? [".vp-code-line", ".vp-code-start"]
        : line.matches(".vp-quote")
          ? [".vp-quote", ".vp-quote-start"]
          : line.matches(".vp-list")
            ? [".vp-list", ".vp-hang-number,.vp-hang-bullet"]
            : line.matches(".paragraph-continuation")
              ? [".paragraph-continuation,[data-line-level]", "[data-line-level]"]
              : null
      if (group) {
        while (
          !line.matches(group[1]) &&
          line.previousElementSibling instanceof HTMLElement &&
          line.previousElementSibling.matches(group[0])
        )
          line = line.previousElementSibling
      }
      if (
        !group &&
        (line.matches(".vp-fence-marker:not(:has(.cm-foldPlaceholder)),.vp-html-gap") ||
          (!line.textContent?.trim() && !line.querySelector("img,svg,.cm-foldPlaceholder")))
      ) {
        this.clear()
        return false
      }
    }
    const source = wrap ?? media ?? link ?? line
    if (wrap && wrap === this.source && cell && this.tableHover && ui.root.childElementCount) {
      this.tableHover(cell)
      return true
    }
    if (source && source === this.source && !selected && ui.root.childElementCount) return true
    this.clear()
    if (!source) return false
    this.source = source
    const pos = Number(
      wrap?.dataset.tableFrom ?? media?.dataset.toolFrom ?? media?.dataset.mediaFrom ?? v.posAtDOM(source),
    )
    if (!Number.isFinite(pos) || pos < 0 || pos > v.state.doc.length || pos <= (frontMatter(v.state)?.to ?? -1))
      return false
    this.offset = pos
    if (link && !cell) return this.link(link, pos)
    if (media && !cell) {
      const handled = mediaControls(ui, v, media, selected, this.write)
      if (selected) {
        this.pinned = handled
        return handled
      }
      if (media.matches(".vp-math-inline,.is-inline") || (line && !media.matches(".vp-figure"))) return handled
    }
    const controls = wrap && cell ? tableControls(ui, v, wrap, cell, () => this.offset) : undefined
    this.tableHover = controls?.hover
    const extra = controls?.items
    const row = source === line && line?.dataset.lineLevel !== undefined ? line : null
    const level = Number(row?.dataset.lineLevel ?? 0)
    const anchor = wrap?.querySelector("thead tr") ?? wrap ?? line ?? media ?? source
    const rect = row ? markerBox(row) : anchor.getBoundingClientRect()
    const viewport = v.scrollDOM.getBoundingClientRect()
    if (viewport.height && (rect.bottom <= viewport.top || rect.top >= viewport.bottom)) return !!media
    const left = (wrap ?? anchor).getBoundingClientRect().left
    const x = Math.max(viewport.left + 2, left - (wrap ? 40 : 28))
    let center = rect.top + rect.height / 2
    if (line && !wrap && !media && !row) {
      const style = getComputedStyle(line)
      const height = parseFloat(style.lineHeight)
      if (height) center = rect.top + (parseFloat(style.paddingTop) || 0) + height / 2
    }
    // Fixed overlays escape the scroller. Only show a complete, aligned handle.
    const y = center - 11
    if (viewport.height && (y < viewport.top + 2 || y + 22 > viewport.bottom - 2)) return !!media
    const block = () => blockAt(v.state.doc, this.offset)
    if (!v.state.readOnly) {
      const grip = ui.button(
        "⠿",
        label(level ? "section" : "move"),
        x,
        y,
        () => {
          if (!row) return ui.popup(grip, this.actions(block(), extra))
          this.clear()
          v.plugin(headingMenu)?.open(markerBox(row), v.state.doc.lineAt(this.offset).from, level)
        },
        (dx, _dy, e) => this.drop(dx, e),
        "bt-block-grip",
      )
      if (level && x - viewport.left >= 28) {
        const heading = block()
        const badge = ui.button("H" + level, label("collapseSection"), x - 26, y,
          () => this.fold(heading), undefined, "bt-heading-fold")
        badge.disabled = blockAt(v.state.doc, heading.from, true).to <= heading.to
        this.syncFoldButton(badge, heading.from)
      }
      if (wrap && left - viewport.left < 42) grip.style.width = "18px"
      grip.setAttribute("aria-haspopup", "menu")
    } else if (extra || line?.classList.contains("vp-code-line")) {
      const copy = extra?.[0] ?? ([t("copy"), () => this.copyCode(block())] as Item)
      const grip = ui.button("⠿", label("block"), x, y, () => ui.popup(grip, [copy]))
    }
    return !!media
  }
  link(el: HTMLElement, pos: number) {
    const { view: v, ui } = this
    let node = syntaxTree(v.state).resolve(pos, 1)
    while (node.parent && node.name !== "Link") node = node.parent
    const url = node.getChild("URL"),
      marks = node.getChildren("LinkMark")
    if (!url || marks.length < 2) return false
    const address = v.state.sliceDoc(url.from, url.to)
    const box = document.createElement("div")
    box.className = "bt-link"
    const text = document.createElement("span")
    text.textContent = text.dataset.tip = address
    box.append(text)
    const items: Item[] = [
      [label("open"), () => editorBridge.onLink(address)],
      [t("copy"), () => navigator.clipboard.writeText(address)],
    ]
    if (!v.state.readOnly)
      items.push(
        [
          t("sourceMode"),
          () => {
            v.dispatch({ selection: { anchor: url.from, head: url.to } })
            v.focus()
          },
        ],
        [label("unlink"), () => this.write(node.from, node.to, v.state.sliceDoc(marks[0].to, marks[1].from))],
      )
    for (const [name, run] of items) {
      const b = document.createElement("button")
      b.textContent = name
      b.onclick = () => {
        this.clear()
        run()
      }
      box.append(b)
    }
    const rect = el.getBoundingClientRect()
    ui.put(box, rect.left, rect.bottom + 4)
    return true
  }
  copyCode(b: Block) {
    const lines = this.view.state.sliceDoc(b.from, b.to).split("\n")
    lines.shift()
    if (/^\s*(?:`{3,}|~{3,})\s*$/.test(lines.at(-1) ?? "")) lines.pop()
    return navigator.clipboard.writeText(lines.join("\n"))
  }
  foldedEnd(from: number) {
    let to = 0
    foldedRanges(this.view.state).between(from, from, (start, end) => {
      if (start === from) to = end
    })
    return to
  }
  syncFoldButton(button: HTMLButtonElement, pos: number) {
    const folded = !!this.foldedEnd(this.view.state.doc.lineAt(pos).to)
    const title = label(folded ? "expandSection" : "collapseSection")
    button.dataset.tip = title
    button.setAttribute("aria-label", title)
    button.setAttribute("aria-expanded", String(!folded))
  }
  fold(b: Block) {
    const v = this.view
    const from = v.state.doc.lineAt(b.from).to
    const folded = this.foldedEnd(from)
    const to = folded || blockAt(v.state.doc, b.from, true).to
    if (to <= (b.level ? b.to : from)) return
    const inside = v.state.selection.ranges.some(r => r.to > from && r.from <= to)
    v.dispatch({
      effects: (folded ? unfoldEffect : foldEffect).of({ from, to }),
      selection: !folded && inside ? { anchor: from } : undefined,
    })
  }
  lineMenu(from: number) {
    const doc = this.view.state.doc
    const b = blockAt(doc, from)
    const raw = doc.sliceString(b.from, b.to)
    const body = b.level ? raw.replace(/^ {0,3}#{1,6}(?:[ \t]+|$)/, "").replace(/\n[ \t]*[=-]+[ \t]*$/, "") : raw
    const lines = body.split("\n")
    const convert = (text: string) => () => this.write(b.from, b.to, text)
    const quote = lines.map((line) => "> " + line).join("\n")
    const fence = "~".repeat(Math.max(3, ...Array.from(body.matchAll(/^ {0,3}(~+)/gm), (m) => m[1].length + 1)))
    const conversions: Item[] = [
      [t("bulletList"), convert(lines.map((line) => "- " + line).join("\n"))],
      [t("orderedList"), convert(lines.map((line, i) => i + 1 + ". " + line).join("\n"))],
      [t("taskList"), convert(lines.map((line) => "- [ ] " + line).join("\n"))],
      [t("quote"), convert(quote)],
      [t("insertCodeBlock"), convert(fence + "\n" + body + "\n" + fence)],
      [t("alertBox"), convert("> [!NOTE]\n" + quote)],
    ]
    const actions = this.actions(b, [], false)
    actions.unshift([
      t("insertBelow"),
      () =>
        this.write(
          b.to,
          b.to,
          b.to === doc.length || !doc.lineAt(b.to + 1).text.trim() ? "\n\n" : "\n\n\n",
          b.to + 2,
        ),
    ])
    return { actions, conversions }
  }
  actions(b: Block, extra: Item[] = [], withLevels = true): Item[] {
    const v = this.view
    const doc = v.state.doc
    const raw = doc.sliceString(b.from, b.to)
    const items: Item[] = extra.filter(([name]) => name !== t("tableDelete"))
    if (b.level || b.kind === "FencedCode") items.push([label("fold"), () => this.fold(b)])
    if (b.level)
      items.push([
        label("anchor"),
        () => {
          const h = parseOutline(doc.toString()).headings.find((h) => h.pos === b.from)
          if (h) void navigator.clipboard.writeText("#" + h.slug)
        },
      ])
    if (b.kind === "FencedCode") {
      items.push(
        [t("copy"), () => this.copyCode(b)],
        [
          label("numbers"),
          () => {
            v.dom.classList.toggle("bt-numbers")
            v.requestMeasure()
          },
        ],
      )
    } else if (!extra.length) items.push([t("copy"), () => navigator.clipboard.writeText(raw)])
    items.push([t("duplicate"), () => this.write(b.to, b.to, "\n\n" + raw)])
    for (const down of [false, true]) {
      let p = down ? b.to + 1 : b.from - 1
      while (p >= 0 && p <= doc.length && !doc.lineAt(p).text.trim())
        p = down ? doc.lineAt(p).to + 1 : doc.lineAt(p).from - 1
      if (p > (frontMatter(v.state)?.to ?? -1) && p <= doc.length) {
        items.push([t(down ? "moveLineDown" : "moveLineUp"), () => this.move(b, blockAt(doc, p), down, 0)])
      }
    }
    if (withLevels && (b.level || (b.kind === "Paragraph" && !raw.includes("\n") && !/^(!\[|\$|<)/.test(raw)))) {
      const body = raw.replace(/^ {0,3}#{1,6}\s+/, "").replace(/\n\s*[=-]+\s*$/, "")
      for (const [key, prefix] of [...levels, ...otherFormats])
        items.push([t(key), () => this.write(b.from, b.to, prefix + body)])
    }
    if (extra.length) items.push(...extra.filter(([name]) => name === t("tableDelete")))
    else items.push([t("delete"), () => this.write(b.from, b.to, "")])
    return items
  }
  move(b: Block, target: Block, after: boolean, depth: number) {
    const doc = this.view.state.doc
    const result = moveBlock(doc, b, target, after, depth)
    if (!result) return
    const start = Math.min(b.from, target.from)
    const end = Math.max(b.to, target.to)
    if (b.kind === "ListItem") {
      const before = doc.toString()
      let from = 0,
        tail = 0
      while (from < before.length && before[from] === result.text[from]) from++
      while (
        tail < Math.min(before.length, result.text.length) - from &&
        before.at(-tail - 1) === result.text.at(-tail - 1)
      )
        tail++
      this.write(from, before.length - tail, result.text.slice(from, result.text.length - tail), result.anchor)
    } else this.write(start, end, result.text.slice(start, result.text.length - (doc.length - end)), result.anchor)
  }
  private stopScroll() {
    if (this.frame !== undefined) cancelAnimationFrame(this.frame)
    this.frame = undefined
    this.remainder = 0
  }

  private scrollStep = (time: number) => {
    this.frame = undefined
    const pointer = this.blockPointer
    if (!pointer || !this.ui.drag?.moved) return
    const pane = this.view.scrollDOM
    const { top, bottom } = pane.getBoundingClientRect()
    const speed = edgeSpeed(pointer.clientY, top, bottom)
    const elapsed = clamp(time - this.lastFrame, 40)
    this.lastFrame = time
    if (!speed || (speed < 0 ? pane.scrollTop <= 0 : pane.scrollTop >= pane.scrollHeight - pane.clientHeight - 0.5)) {
      this.remainder = 0
      return
    }
    const delta = this.remainder + speed * elapsed / 1000
    const step = Math.trunc(delta)
    this.remainder = delta - step
    this.frame = requestAnimationFrame(this.scrollStep)
    if (step) pane.scrollTop += step
  }

  drop(dx: number, e: PointerEvent) {
    const { view: v, ui } = this
    const doc = v.state.doc
    const viewport = v.scrollDOM.getBoundingClientRect()
    this.blockPointer = e
    if (!edgeSpeed(e.clientY, viewport.top, viewport.bottom)) this.stopScroll()
    else if (this.frame === undefined) {
      this.lastFrame = performance.now()
      this.frame = requestAnimationFrame(this.scrollStep)
    }
    const y = clamp(e.clientY, viewport.bottom - 2, viewport.top + 2)
    const pos = v.posAtCoords({ x: clamp(e.clientX, viewport.right - 8, viewport.left + 8), y })
    if (pos == null || pos <= (frontMatter(v.state)?.to ?? -1)) return
    const b = blockAt(doc, this.offset, !e.altKey)
    const target = blockAt(doc, pos, !!b.level && !e.altKey)
    if ((target.from < b.from && target.to >= b.from) || (target.from <= b.to && target.to > b.to)) return
    const a = v.coordsAtPos(target.from),
      z = v.coordsAtPos(target.to)
    if (!a || !z) return
    const after = e.clientY > (a.top + (target.level ? a.bottom : z.bottom)) / 2
    const depth = b.kind === "ListItem" ? Math.round(dx / 28) : 0
    if (pos >= b.from && pos <= b.to && !depth) return
    const left = Math.max(viewport.left, a.left + depth * 20)
    ui.showMark(left, clamp(after ? z.bottom : a.top, viewport.bottom - 3, viewport.top + 1), Math.max(8, viewport.right - left - 14), 2)
    return () => this.move(b, target, after, depth)
  }
}

const bodyPlugin = ViewPlugin.fromClass(BodyTools)
export const bodyTools = [
  codeFolding({
    placeholderDOM(_view, unfold) {
      const button = document.createElement("button")
      button.type = "button"
      button.className = "cm-foldPlaceholder"
      button.dataset.tip = label("expandBlock")
      button.setAttribute("aria-label", label("expandBlock"))
      button.onmousedown = event => event.preventDefault()
      button.onclick = unfold
      return button
    },
  }),
  bodyPlugin,
  lineActions.of((view, from) => view.plugin(bodyPlugin)?.lineMenu(from)),
]

export function toggleCurrentSection(view: EditorView) {
  const plugin = view.plugin(bodyPlugin)
  if (!plugin || view.composing) return
  const { doc, selection } = view.state
  const heading = parseOutline(doc.toString()).headings.filter(h => h.pos <= selection.main.head).at(-1)
  if (heading) plugin.fold(blockAt(doc, heading.pos))
}
