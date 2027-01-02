import { openImageLightbox } from "./imageLightbox"
import { openSource } from "./livePreview"
import { renderKatex, renderMermaidSvg } from "./diagrams"
import type { EditorView } from "@codemirror/view"
import { t } from "../../shared/i18n"
import { editorBridge } from "./bridge"
import { picture, formatPicture, type Picture } from "./bodyImages"
import { toolIcon, label, clamp, type Item, type Overlay } from "./bodyOverlay"

function zoom(el: Element) {
  const dialog = document.createElement("dialog")
  dialog.className = "bt-zoom"
  const close = document.createElement("button")
  close.textContent = "×"
  close.dataset.tip = t("close")
  close.setAttribute("aria-label", t("close"))
  const copy = el.cloneNode(true) as HTMLElement
  dialog.append(close, copy)
  dialog.onclick = (e) => {
    if (e.target === dialog || e.target === close) dialog.close()
  }
  dialog.onclose = () => dialog.remove()
  document.body.append(dialog)
  dialog.showModal()
}

function saveSvg(svg: SVGElement) {
  const data = new XMLSerializer().serializeToString(svg)
  const a = document.createElement("a")
  a.href = URL.createObjectURL(new Blob([data], { type: "image/svg+xml" }))
  a.download = "mermaid.svg"
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}

export const mediaSelector = ".vp-figure,.vp-math,.vp-mermaid,.vp-html"
export function mediaControls(
  ui: Overlay,
  view: EditorView,
  el: HTMLElement,
  selected: boolean,
  write: (from: number, to: number, text: string) => void,
) {
  const from = Number(el.dataset.toolFrom ?? el.dataset.mediaFrom)
  const to = Number(el.dataset.toolTo ?? el.dataset.mediaTo)
  const img = el.querySelector("img")
  const raw = view.state.sliceDoc(from, to)
  const data = img && picture(raw)
  if (el.matches(".vp-html") && !data) return false
  if (selected) {
    ui.active = img ?? el
    ui.active.classList.add("bt-selected")
  }
  const bounds = (img ?? el).getBoundingClientRect()
  const viewport = view.scrollDOM.getBoundingClientRect()
  const top = Math.max(viewport.top, bounds.top)
  const bottom = Math.min(viewport.bottom, bounds.bottom)
  const right = Math.min(viewport.right, bounds.right)
  const left = Math.max(viewport.left, bounds.left)
  const items: Item[] = [
    [label("zoom"), () => img ? openImageLightbox(img) : zoom(el)],
    [t("copy"), () => navigator.clipboard.writeText(el.dataset.tex ?? el.dataset.diagram ?? raw)],
  ]
  const svg = el.querySelector("svg")
  if (svg && el.dataset.diagram != null) items.push(["SVG ↓", () => saveSvg(svg)])
  const edit = () => el.click()
  if (!view.state.readOnly) {
    items.push([t("sourceMode"), edit])
    if (img && data) {
      const style = getComputedStyle(view.contentDOM)
      const max = Math.max(
        32,
        Math.floor(
          view.contentDOM.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) ||
            bounds.width,
        ),
      )
      const apply = (props: Partial<Picture>) => write(from, to, formatPicture({ ...data, ...props }))
      const resize = (width: number) => apply({ width: Math.round(width) })
      for (const pct of [25, 50, 75, 100]) items.push([pct + "%", () => resize((max * pct) / 100)])
      if (view.state.doc.lineAt(from).from === from && view.state.doc.lineAt(to).to === to) {
        items.push(
          [t("tableAlignLeft"), () => apply({ align: "left" })],
          [t("tableAlignCenter"), () => apply({ align: "center" })],
          [t("tableAlignRight"), () => apply({ align: "right" })],
        )
      }
      items.push([
        t("replace"),
        () => {
          view.dispatch({ selection: { anchor: from, head: to } })
          editorBridge.current?.pickImage()
        },
      ])
      if (data.width) items.push([label("reset"), () => apply({ width: undefined })])
      if (raw.startsWith("<")) items.push([label("restore"), () => write(from, to, formatPicture(data, true))])
      if (selected)
        for (const sx of [-1, 1])
          for (const sy of [-1, 1]) {
            const x = sx < 0 ? bounds.left : bounds.right,
              y = sy < 0 ? bounds.top : bounds.bottom
            if (
              viewport.height &&
              (y < viewport.top || y > viewport.bottom || x < viewport.left || x > viewport.right)
            )
              continue
            const dot = ui.button(
              "",
              label("resize"),
              x - 5,
              y - 5,
              () => {},
              (dx, dy) => {
                const ratio = bounds.width / (bounds.height || 1)
                const width = clamp(
                  bounds.width + (Math.abs(dx) >= Math.abs(dy) ? dx * sx : dy * sy * ratio),
                  max,
                  24,
                )
                const h = width / ratio
                ui.showMark(
                  sx < 0 ? bounds.right - width : bounds.left,
                  sy < 0 ? bounds.bottom - h : bounds.top,
                  width,
                  h,
                )
                return () => resize(width)
              },
            )
            dot.className = "bt-corner"
            dot.style.cursor = sx === sy ? "nwse-resize" : "nesw-resize"
          }
    }
  }
  const bar = document.createElement("div")
  bar.className = "bt-media"
  bar.role = "toolbar"
  bar.setAttribute("aria-label", label("block"))
  const add = (title: string, run: () => void) => {
    const button = ui.button("", title, 0, 0, run)
    button.append(toolIcon(title))
    bar.append(button)
    return button
  }
  if (selected) {
    if (!view.state.readOnly) add(t("sourceMode"), edit)
    add(t("copy"), items[1][1])
    add(label("zoom"), items[0][1])
  }
  const more = add(label("block"), () => ui.popup(more, items))
  more.setAttribute("aria-haspopup", "menu")
  ui.root.append(bar)
  const w = bar.offsetWidth,
    h = bar.offsetHeight
  const inside = right - left >= w + 20 && bottom - top >= h + 20
  const x = clamp(right - w - (inside ? 10 : 0), viewport.right - w - 4, viewport.left + 4)
  const y = inside ? top + 10 : top - h - 6 >= viewport.top ? top - h - 6 : bottom + 6
  ui.put(bar, x, clamp(y, viewport.bottom - h - 4, viewport.top + 4))
  return true
}

// Create a fresh host for each draft. Detached hosts cannot replace a more
// recent diagram if the renderer completes requests out of order.
export class DraftPreview {
  private timer?: number
  private panel?: HTMLElement
  private draft?: string
  destroy() {
    clearTimeout(this.timer)
    this.panel?.remove()
    this.panel = this.draft = undefined
  }
  update(view: EditorView) {
    const range = openSource(view)
    const raw = range && view.state.sliceDoc(range.from, range.to)
    if (raw === this.draft || view.composing) return
    this.destroy()
    if (!raw || !range) return
    const fence = /^\s*(`{3,}|~{3,})\s*(mermaid|math|katex|latex)[^\n]*\n([\s\S]*?)\n\s*\1\s*$/i.exec(raw)
    const math = /^(\${1,2})([\s\S]+?)\1$/.exec(raw)
    const source = fence?.[3] ?? math?.[2]
    if (!source) return
    this.draft = raw
    this.timer = window.setTimeout(() => {
      const bounds = view.scrollDOM.getBoundingClientRect()
      const cursor = view.coordsAtPos(view.state.selection.main.head)
      const panel = (this.panel = document.createElement("aside"))
      panel.className = "bt-draft"
      panel.setAttribute("aria-label", t("liveMode"))
      panel.style.right = Math.max(8, innerWidth - bounds.right + 12) + "px"
      panel.style.maxWidth = Math.max(90, bounds.width * 0.55) + "px"
      if (cursor && cursor.bottom > bounds.bottom - 200) panel.style.top = bounds.top + 10 + "px"
      else panel.style.bottom = innerHeight - bounds.bottom + 10 + "px"
      document.body.append(panel)
      if (fence?.[2].toLowerCase() === "mermaid") {
        panel.textContent = "…"
        void renderMermaidSvg(source)
          .then((svg) => {
            if (this.panel === panel) panel.innerHTML = svg
          })
          .catch((err) => {
            if (this.panel === panel) panel.textContent = String(err).slice(0, 240)
          })
      } else panel.append(renderKatex(source, math?.[1] !== "$"))
    }, 180)
  }
}
