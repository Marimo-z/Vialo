import { FLYOUT_GAP } from "../../shared/lib/placeMenu"
import { lineFlyout, type LineCommands } from "./lineFlyout"
import { Facet, StateEffect } from "@codemirror/state"
import { syntaxTree } from "@codemirror/language"
import { Decoration, EditorView, ViewPlugin, type ViewUpdate } from "@codemirror/view"
import { t, type Key } from "../../shared/i18n"
import { setHeading } from "./format"
import { unformattedProse } from "./incrementalProse"
import { frontMatter } from "./livePreview"

// Live preview contributes block commands. Source mode keeps the level picker alone.
export const lineActions = Facet.define<(view: EditorView, from: number) => LineCommands | undefined>()

export function markerBox(target: HTMLElement) {
  const rect = target.getBoundingClientRect()
  const height = parseFloat(getComputedStyle(target).lineHeight)
  return target.dataset.lineLevel === "0" && height && height < rect.height
    ? new DOMRect(rect.x, rect.y, rect.width, height) : rect
}

function topLevel(tree: ReturnType<typeof syntaxTree>, pos: number) {
  let node = tree.resolve(pos, 1)
  while (node.parent && node.parent.name !== "Document") node = node.parent
  return node
}

// A soft or hard Markdown break creates a second CodeMirror line, not a new paragraph.
const hoverContinuation = StateEffect.define<number | null>()

// Use the same eligibility for painting and hit testing. Only a direct child
// of the document can be changed without removing a container's Markdown.
function lineMarkers(view: EditorView, hovered: number | null = null) {
  const { state, viewport } = view
  if (state.readOnly) return Decoration.none
  const { doc } = state
  const tree = syntaxTree(state)
  const matterEnd = frontMatter(state)?.to ?? -1
  const plain = state.facet(unformattedProse)
  const live = state.facet(lineActions).length > 0
  const marks = []
  const end = doc.lineAt(viewport.to).number
  for (let n = doc.lineAt(viewport.from).number; n <= end; n++) {
    const line = doc.line(n)
    if (line.from <= matterEnd) continue
    const offset = line.text.search(/\S/)
    if (offset < 0) continue
    const start = line.from + offset
    const node = topLevel(tree, start)
    const heading = /^(ATX|Setext)Heading([1-6])$/.exec(node.name)
    if (heading) {
      if (node.from !== start) continue
    } else if ((node.name !== "Paragraph" && !plain) || /^\s*(?:<|!\[|\||\$\$|\[toc\]\s*$)/i.test(line.text)) {
      continue
    }
    if (!heading && (plain ? n > 1 && doc.line(n - 1).text.trim() : node.from < line.from)) {
      marks.push(Decoration.line({ class: "paragraph-continuation" }).range(line.from))
      continue
    }
    const level = heading?.[2] ?? "0"
    if (live) {
      marks.push(Decoration.line({ attributes: { "data-line-level": level } }).range(line.from))
      continue
    }
    // Large unformatted documents omit the Markdown tree. Bound the fallback
    // scan to the viewport so hovering never walks the entire file.
    let last = n
    if (plain) {
      while (last < end && doc.line(last + 1).text.trim()) last++
    }
    const to = plain ? doc.line(last).to : node.to
    const contains = (pos: number) => pos >= line.from && pos <= to
    const active = !heading && ((hovered !== null && contains(hovered)) ||
      state.selection.ranges.some(({ head }) => contains(head)))
    marks.push(Decoration.line({ class: active ? "paragraph-active" : "", attributes: {
      "data-line-level": level,
      "data-line-mark": heading ? "h" + level : "¶",
    } }).range(line.from))
  }
  return Decoration.set(marks)
}

function applyLevel(view: EditorView, from: number, level: number) {
  const { state } = view
  if (state.readOnly) return
  const line = state.doc.lineAt(from)
  const pos = from + line.text.search(/\S/)
  const node = topLevel(syntaxTree(state), pos)
  if (node.name.startsWith("SetextHeading")) {
    const underline = state.doc.lineAt(node.to)
    const prefix = level ? "#".repeat(level) + " " : ""
    view.dispatch({
      changes: [{ from: pos, insert: prefix }, { from: underline.from - 1, to: underline.to }],
      selection: { anchor: pos + prefix.length }, userEvent: "input.format",
    })
    return
  }
  const { main, ranges } = state.selection
  if (!main.empty || ranges.length > 1 || state.doc.lineAt(main.head).from !== from) {
    view.dispatch({ selection: { anchor: from } })
  }
  setHeading(view, level)
}

export const headingMenu = ViewPlugin.fromClass(class {
  menu?: HTMLElement
  hovered: number | null = null
  markers: ReturnType<typeof lineMarkers>
  constructor(readonly view: EditorView) {
    this.markers = lineMarkers(view)
  }

  close = () => {
    this.menu?.remove()
    this.menu = undefined
    document.removeEventListener("pointerdown", this.outside, true)
    window.removeEventListener("resize", this.close)
    this.view.scrollDOM.removeEventListener("scroll", this.close)
  }

  outside = (event: Event) => {
    if (!this.menu?.contains(event.target as Node)) this.close()
  }

  update(update: ViewUpdate) {
    const previous = this.hovered
    if (update.docChanged) this.hovered = null
    for (const tr of update.transactions) {
      for (const effect of tr.effects) if (effect.is(hoverContinuation)) this.hovered = effect.value
    }
    const { state, startState } = update
    const live = state.facet(lineActions).length > 0
    const moved = !live && update.selectionSet && state.doc.lineAt(state.selection.main.head).from !==
      startState.doc.lineAt(startState.selection.main.head).from
    if (live !== (startState.facet(lineActions).length > 0) || previous !== this.hovered || moved || update.docChanged || update.viewportChanged ||
        state.readOnly !== startState.readOnly || syntaxTree(state) !== syntaxTree(startState)) {
      this.markers = lineMarkers(this.view, this.hovered)
    }
    if (this.menu && (update.docChanged || update.selectionSet || update.state.readOnly)) this.close()
  }

  destroy() { this.close() }

  open(box: DOMRect, from: number, current: number) {
    const { view } = this
    this.close()
    const menu = this.menu = document.createElement("div")
    menu.className = "ctx-menu line-heading-menu"
    menu.setAttribute("role", "menu")
    menu.setAttribute("aria-label", t("paragraphMenu"))
    const items: HTMLButtonElement[] = []
    for (let level = 0; level <= 6; level++) {
      const item = document.createElement("button")
      item.type = "button"
      item.tabIndex = -1
      item.setAttribute("role", "menuitemradio")
      item.setAttribute("aria-checked", String(level === current))
      const mark = document.createElement("span")
      mark.setAttribute("aria-hidden", "true")
      mark.textContent = level ? "H" + level : "¶"
      item.append(mark, t(level ? ("heading" + level) as Key : "paragraph"))
      item.onclick = () => {
        this.close()
        if (level !== current) applyLevel(view, from, level)
        view.focus()
      }
      items.push(item)
      menu.append(item)
    }
    const commands = view.state.facet(lineActions)[0]?.(view, from)
    const first = commands ? lineFlyout(menu, items, commands, current, () => {
      this.close()
      view.focus()
    }) : items[current]
    if (!commands) menu.onkeydown = event => {
      const index = items.indexOf(document.activeElement as HTMLButtonElement)
      switch (event.key) {
        case "ArrowDown": items[(index + 1) % items.length].focus(); break
        case "ArrowUp": items[(index + items.length - 1) % items.length].focus(); break
        case "Home": items[0].focus(); break
        case "End": items[items.length - 1].focus(); break
        case "Escape": this.close(); view.focus(); break
        default: return
      }
      event.preventDefault()
      event.stopPropagation()
    }
    menu.addEventListener("focusout", event => {
      if (event.relatedTarget && !menu.contains(event.relatedTarget as Node)) this.close()
    })
    document.body.append(menu)
    // Prefer the margin so the line being formatted remains readable.
    const left = box.left - 36 - menu.offsetWidth
    const below = box.bottom + 4
    const above = box.top - menu.offsetHeight - 4
    const top = left >= 8 ? box.top + box.height / 2 - menu.offsetHeight / 2 :
      below + menu.offsetHeight <= innerHeight - 8 || above < 8 && box.top < innerHeight / 2 ? below : above
    let x = Math.max(8, Math.min(left >= 8 ? left : box.left - 28, innerWidth - menu.offsetWidth - 8))
    // Reserve one full panel on either side before opening the flyout.
    const space = menu.offsetWidth + FLYOUT_GAP + 8
    if (commands && x < space && innerWidth - x - menu.offsetWidth < space) {
      x = Math.max(8, innerWidth - menu.offsetWidth - space)
    }
    menu.style.left = x + "px"
    menu.style.top = Math.max(8, Math.min(top, innerHeight - menu.offsetHeight - 8)) + "px"
    document.addEventListener("pointerdown", this.outside, true)
    window.addEventListener("resize", this.close)
    view.scrollDOM.addEventListener("scroll", this.close)
    first.focus({ preventScroll: true })
    if (first.offsetTop + first.offsetHeight > menu.clientHeight) menu.scrollTop = first.offsetTop
  }
}, {
  decorations: plugin => plugin.markers,
  eventHandlers: {
    mouseover(event, view) {
      if (view.state.facet(lineActions).length) return
      const row = (event.target as Element).closest(".paragraph-continuation")
      const start = row ? view.posAtDOM(row) : null
      if (start !== this.hovered) view.dispatch({ effects: hoverContinuation.of(start) })
    },
    mouseleave(_event, view) {
      if (this.hovered !== null) view.dispatch({ effects: hoverContinuation.of(null) })
    },
    mousedown(event, view) {
      if (view.state.facet(lineActions).length || event.button || view.state.readOnly || !(event.target instanceof HTMLElement)) return false
      const target = event.target
      if (!target.matches(".cm-content > .cm-line[data-line-level]")) return false
      const box = markerBox(target)
      const dy = event.clientY - box.top - box.height / 2
      if (event.clientX >= box.left || event.clientX < box.left - 30 || Math.abs(dy) > 12) return false
      event.preventDefault()
      this.open(box, view.state.doc.lineAt(view.posAtDOM(target)).from, Number(target.dataset.lineLevel))
      return true
    },
  },
})
