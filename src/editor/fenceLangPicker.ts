import { EditorView, ViewPlugin, type ViewUpdate } from "@codemirror/view"
import { t } from "../i18n"
import { filterCodeLanguages } from "./codeLanguages"
import { fenceAt, fenceBodyRange, findFences, setFenceLanguage, type FenceInfo } from "./format"

const PICKER_WIDTH = 148
const DIAGRAM_LANGS = new Set(["mermaid", "math", "katex", "latex"])

type Box = { top: number; left: number; width: number; height: number }

type Measure = {
  backgrounds: { key: string; box: Box }[]
  active: { fence: FenceInfo; box: Box } | null
}

function measureBody(view: EditorView, fence: FenceInfo): Box | null {
  const body = fenceBodyRange(view.state.doc, fence)
  if (!body) return null
  const start = view.coordsAtPos(body.from)
  const end = view.coordsAtPos(body.to)
  if (!start || !end) return null
  const scroll = view.scrollDOM.getBoundingClientRect()
  const content = view.contentDOM.getBoundingClientRect()
  const style = getComputedStyle(view.contentDOM)
  const padLeft = Number.parseFloat(style.paddingLeft) || 0
  const padRight = Number.parseFloat(style.paddingRight) || 0
  const top = start.top - scroll.top + view.scrollDOM.scrollTop - 12
  const bottom = end.bottom - scroll.top + view.scrollDOM.scrollTop + 14
  const left = content.left - scroll.left + view.scrollDOM.scrollLeft + padLeft
  const width = Math.max(160, content.width - padLeft - padRight)
  return {
    top,
    left,
    width,
    height: Math.max(28, bottom - top),
  }
}

class FenceLangPickerHost {
  readonly layer: HTMLDivElement
  readonly picker: HTMLDivElement
  readonly input: HTMLInputElement
  readonly list: HTMLDivElement
  private backgrounds = new Map<string, HTMLDivElement>()
  private fence: FenceInfo | null = null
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
      this.query = this.input.value
      this.renderList()
    })
    this.input.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault()
        this.input.blur()
        this.view.focus()
        return
      }
      if (event.key === "Enter") {
        event.preventDefault()
        const options = this.options()
        this.apply(options[0] ?? this.query.trim())
      }
    })
    this.list.addEventListener("mousedown", (event) => {
      const target = event.target
      if (!(target instanceof HTMLElement)) return
      const button = target.closest("button[data-lang]")
      if (!(button instanceof HTMLButtonElement)) return
      event.preventDefault()
      this.apply(button.dataset.lang ?? "")
    })

    this.schedule()
  }

  update(update: ViewUpdate) {
    if (update.docChanged || update.selectionSet || update.geometryChanged || update.viewportChanged) {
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
        const activeFence = selection.empty ? fenceAt(view, selection.head) : null
        const activeBox = activeFence ? measureBody(view, activeFence) : null
        return {
          backgrounds,
          active: activeFence && activeBox ? { fence: activeFence, box: activeBox } : null,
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

    const { fence, box } = measure.active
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
    this.picker.style.width = `${PICKER_WIDTH}px`
    this.picker.style.left = `${box.left + box.width - PICKER_WIDTH - 14}px`
    this.picker.style.top = `${box.top + box.height - 40}px`
    if (this.focused) this.renderList()
  }

  private options(): string[] {
    const filtered = filterCodeLanguages(this.query, 10)
    const typed = this.query.trim().toLowerCase()
    if (typed && !filtered.includes(typed)) return [typed, ...filtered].slice(0, 10)
    return filtered
  }

  private renderList() {
    const current = (this.fence?.info || "plaintext").toLowerCase()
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
