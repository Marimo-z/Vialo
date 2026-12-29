import { EditorView, ViewPlugin, type ViewUpdate } from "@codemirror/view"
import { t } from "../../shared/i18n"
import { filterCodeLanguages } from "./codeLanguages"
import { fenceAt, fenceBodyRange, findFences, setFenceLanguage, type FenceInfo } from "./format"

const PICKER_WIDTH = 120
const PICKER_INSET = 8
const DIAGRAM_LANGS = new Set(["mermaid", "math", "katex", "latex"])

type Box = { top: number; left: number; width: number; height: number }
type Corner = { right: number; bottom: number }

type Measure = {
  backgrounds: { key: string; box: Box }[]
  active: { fence: FenceInfo; box: Box; corner: Corner } | null
}

function scrollPoint(view: EditorView, clientX: number, clientY: number) {
  const scroll = view.scrollDOM.getBoundingClientRect()
  return {
    x: clientX - scroll.left + view.scrollDOM.scrollLeft,
    y: clientY - scroll.top + view.scrollDOM.scrollTop,
  }
}

function lineElementAt(view: EditorView, pos: number): HTMLElement | null {
  try {
    const found = view.domAtPos(pos)
    const node = found.node instanceof Element ? found.node : found.node.parentElement
    const line = node?.closest(".cm-line")
    return line instanceof HTMLElement ? line : null
  } catch {
    return null
  }
}

function measureBody(view: EditorView, fence: FenceInfo): Box | null {
  const body = fenceBodyRange(view.state.doc, fence)
  if (!body) return null
  const startBlock = view.lineBlockAt(body.from)
  const endBlock = view.lineBlockAt(body.to)
  const scroll = view.scrollDOM.getBoundingClientRect()
  const content = view.contentDOM.getBoundingClientRect()
  const style = getComputedStyle(view.contentDOM)
  const padLeft = Number.parseFloat(style.paddingLeft) || 0
  const padRight = Number.parseFloat(style.paddingRight) || 0
  const top = startBlock.top - 10
  const bottom = endBlock.bottom + 12
  return {
    top,
    left: content.left - scroll.left + view.scrollDOM.scrollLeft + padLeft,
    width: Math.max(0, content.width - padLeft - padRight),
    height: Math.max(28, bottom - top),
  }
}

/** Bottom-right of the painted code card (last body line), in scroller coords. */
function measureCorner(view: EditorView, fence: FenceInfo, box: Box): Corner {
  const body = fenceBodyRange(view.state.doc, fence)
  const endLine = body ? lineElementAt(view, body.to) : null
  if (endLine) {
    const rect = endLine.getBoundingClientRect()
    const point = scrollPoint(view, rect.right, rect.bottom)
    return { right: point.x, bottom: point.y }
  }
  return { right: box.left + box.width, bottom: box.top + box.height }
}

class FenceLangPickerHost {
  readonly layer: HTMLDivElement
  readonly picker: HTMLDivElement
  readonly input: HTMLInputElement
  readonly list: HTMLDivElement
  private backgrounds = new Map<string, HTMLDivElement>()
  private fence: FenceInfo | null = null
  private rendered?: string
  private selected = 0
  private focused = false
  private query = ""
  private resetQuery = true

  constructor(readonly view: EditorView) {
    this.layer = document.createElement("div")
    this.layer.className = "vp-fence-layer"
    view.scrollDOM.insertBefore(this.layer, view.contentDOM)

    this.picker = document.createElement("div")
    this.picker.className = "vp-lang-picker"
    this.picker.style.display = "none"

    this.input = document.createElement("input")
    this.input.type = "text"
    this.input.spellcheck = false
    this.input.autocomplete = "off"
    this.input.placeholder = t("codeLanguagePlaceholder")

    this.list = document.createElement("div")
    this.list.className = "vp-lang-picker-list"
    this.list.hidden = true

    this.picker.append(this.input, this.list)
    view.scrollDOM.appendChild(this.picker)

    this.input.addEventListener("focus", () => {
      this.focused = true
      this.selected = 0
      this.input.select()
      this.list.scrollTop = 0
      this.renderList()
    })
    this.input.addEventListener("blur", () => {
      window.setTimeout(() => {
        if (this.picker.contains(document.activeElement)) return
        this.focused = false
        this.list.hidden = true
        this.resetQuery = true
        this.schedule()
      }, 0)
    })
    this.input.addEventListener("input", () => {
      this.selected = 0
      this.query = this.input.value
      this.renderList()
    })
    this.input.addEventListener("keydown", (event) => {
      if (event.isComposing || event.keyCode === 229) return
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault()
        const count = this.list.childElementCount
        if (!count) return
        this.selected = (this.selected + (event.key === "ArrowDown" ? 1 : -1) + count) % count
        this.highlightOption()
        this.list.children[this.selected].scrollIntoView({ block: "nearest" })
        return
      }
      if (event.key === "Escape") {
        event.preventDefault()
        this.input.blur()
        this.view.focus()
        return
      }
      if (event.key === "Enter") {
        event.preventDefault()
        const options = this.options()
        this.apply(options[this.selected] ?? this.query.trim())
      }
    })
    this.list.addEventListener("mousedown", (event) => {
      // Keep focus in the filter when the scrollbar, rather than a button, is pressed.
      event.preventDefault()
      const target = event.target
      if (!(target instanceof HTMLElement)) return
      const button = target.closest("button[data-lang]")
      if (!(button instanceof HTMLButtonElement)) return
      this.apply(button.dataset.lang ?? "")
    })

    this.schedule()
  }

  update(update: ViewUpdate) {
    if (
      update.docChanged ||
      update.selectionSet ||
      update.geometryChanged ||
      update.viewportChanged ||
      update.heightChanged
    ) {
      if (update.docChanged || update.selectionSet) this.resetQuery = true
      this.schedule()
    }
  }

  destroy() {
    this.layer.remove()
    this.picker.remove()
  }

  private schedule() {
    this.view.requestMeasure({
      read: (view): Measure => {
        const backgrounds: Measure["backgrounds"] = []
        for (const fence of findFences(view.state.doc)) {
          if (DIAGRAM_LANGS.has(fence.info.toLowerCase())) continue
          const box = measureBody(view, fence)
          if (!box) continue
          backgrounds.push({ key: `${fence.from}:${fence.to}`, box })
        }
        const selection = view.state.selection.main
        // Hide language picker while dragging a range so it doesn't steal selection.
        const activeFence = selection.empty && !view.state.readOnly ? fenceAt(view, selection.head) : null
        const activeBox = activeFence ? measureBody(view, activeFence) : null
        const activeCorner = activeFence && activeBox ? measureCorner(view, activeFence, activeBox) : null
        return {
          backgrounds,
          active:
            activeFence && activeBox && activeCorner
              ? { fence: activeFence, box: activeBox, corner: activeCorner }
              : null,
        }
      },
      write: (measure) => {
        this.applyMeasure(measure)
      },
    })
  }

  private applyMeasure(measure: Measure) {
    const seen = new Set<string>()
    for (const item of measure.backgrounds) {
      seen.add(item.key)
      let node = this.backgrounds.get(item.key)
      if (!node) {
        node = document.createElement("div")
        node.className = "vp-fence-bg"
        this.layer.appendChild(node)
        this.backgrounds.set(item.key, node)
      }
      node.style.top = `${item.box.top}px`
      node.style.left = `${item.box.left}px`
      node.style.width = `${item.box.width}px`
      node.style.height = `${item.box.height}px`
    }
    for (const [key, node] of this.backgrounds) {
      if (seen.has(key)) continue
      node.remove()
      this.backgrounds.delete(key)
    }

    if (!measure.active) {
      this.fence = null
      this.focused = false
      this.picker.style.display = "none"
      return
    }

    const { fence, corner, box } = measure.active
    const sameFence =
      this.fence &&
      this.fence.from === fence.from &&
      this.fence.to === fence.to &&
      this.fence.infoFrom === fence.infoFrom

    this.fence = fence
    if (!this.focused && (this.resetQuery || !sameFence)) {
      this.query = fence.info
      this.input.value = fence.info
      this.list.hidden = true
    }
    this.resetQuery = false

    this.picker.style.display = "flex"
    const width = Math.min(PICKER_WIDTH, Math.max(0, box.width - 2 * PICKER_INSET))
    this.picker.style.width = `${width}px`
    // Pin to the painted last-line bottom-right (not a padded block estimate).
    const pickerHeight = this.input.offsetHeight || 30
    this.picker.style.left = `${corner.right - width - PICKER_INSET}px`
    this.picker.style.top = `${corner.bottom - pickerHeight - PICKER_INSET}px`
    if (this.focused) this.renderList()
  }

  private options(): string[] {
    const filtered = filterCodeLanguages(this.query)
    const typed = this.query.trim().toLowerCase()
    if (typed && !filtered.includes(typed)) return [...filtered, typed]
    return filtered
  }

  private renderList() {
    const current = (this.fence?.info || "plaintext").toLowerCase()
    const key = current + "\n" + this.query
    if (this.rendered === key) {
      this.list.hidden = false
      this.highlightOption()
      return
    }
    this.rendered = key
    const options = this.options()
    this.list.replaceChildren()
    for (const language of options) {
      const button = document.createElement("button")
      button.type = "button"
      button.dataset.lang = language
      button.textContent = language === current ? `${language} ✓` : language
      this.list.appendChild(button)
    }
    this.list.hidden = options.length === 0
    this.highlightOption()
    if (!this.selected) this.list.scrollTop = 0
  }

  private highlightOption() {
    this.list.querySelector(".is-selected")?.classList.remove("is-selected")
    this.list.children[this.selected]?.classList.add("is-selected")
  }

  private apply(language: string) {
    if (!this.fence) return
    const next = language.trim().toLowerCase()
    const value = next === "plaintext" ? "" : next
    setFenceLanguage(this.view, this.fence, value)
    this.query = value
    this.input.value = value
    this.list.hidden = true
    this.focused = false
    this.view.focus()
  }
}

export const fenceLangPicker = ViewPlugin.fromClass(FenceLangPickerHost)
