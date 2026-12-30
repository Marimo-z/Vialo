import { ViewPlugin, type EditorView, type ViewUpdate } from "@codemirror/view"

// CodeMirror measures wrapped lines and block widgets as they enter the viewport.
// Give the browser's vertical scrollbar a fixed range between actual layout edits.
// The editor keeps its own scrollDOM for wheel, touch, selection and split sync.
export const stableScrollbar = ViewPlugin.fromClass(class {
  private rail = document.createElement("div")
  private range = document.createElement("div")
  private observer?: ResizeObserver
  private reset = true
  private started = false
  private extent = 0
  private lastRail = 0
  private previousTop = 0
  private previousMax = 0
  private anchor = 0
  private progress = 0

  constructor(private view: EditorView) {
    const { dom, scrollDOM, contentDOM } = view
    if (typeof ResizeObserver === "undefined") return
    this.rail.className = "editor-scroll-rail"
    this.rail.tabIndex = -1
    this.rail.setAttribute("aria-hidden", "true")
    this.rail.append(this.range)
    dom.append(this.rail)
    this.rail.addEventListener("scroll", this.fromRail)
    scrollDOM.addEventListener("scroll", this.sync)
    this.observer = new ResizeObserver(entries => {
      if (entries.some(entry => entry.target === scrollDOM)) this.reset = true
      this.sync()
    })
    this.observer.observe(scrollDOM)
    this.observer.observe(contentDOM)
  }

  update(update: ViewUpdate) {
    if (update.docChanged || update.transactions.some(tr => tr.reconfigured)) this.reset = true
  }

  private sync = () => {
    const scroller = this.view.scrollDOM
    const height = scroller.clientHeight
    if (!height) return
    // A native drag can advance the rail before its scroll event is delivered.
    // Don't overwrite that movement with the preceding editor frame.
    if (this.extent && this.rail.scrollTop !== this.lastRail && !this.reset) return
    const total = scroller.scrollHeight
    const max = total - height
    const top = Math.max(0, Math.min(max, scroller.scrollTop))
    if (top > 0 || this.rail.scrollTop > 0) this.started = true
    if (this.reset || !this.started || !this.extent || max <= 0) {
      this.reset = false
      this.anchor = this.progress = 0
      this.extent = max > 0 ? max : 0
      this.range.style.height = total + "px"
      this.rail.style.height = height + "px"
      this.rail.hidden = !this.extent
    } else if (max !== this.previousMax) {
      // Rebase at the last known position so a measurement below the viewport
      // cannot make the thumb travel backwards. Both endpoints remain exact.
      this.anchor = this.previousTop < Math.min(this.previousMax, max) ? this.previousTop : 0
      this.progress = this.anchor ? this.lastRail / this.extent : 0
    }
    this.previousTop = top
    this.previousMax = max
    if (!this.extent) return
    const fraction = top <= 0 ? 0 : top >= max ? 1 : top < this.anchor
      ? this.progress * top / this.anchor
      : this.progress + (1 - this.progress) * (top - this.anchor) / (max - this.anchor)
    if (Math.abs(this.lastRail - this.extent * fraction) < 0.5) return
    this.rail.scrollTop = this.extent * fraction
    this.lastRail = this.rail.scrollTop
  }

  private fromRail = () => {
    const top = this.rail.scrollTop
    if (!this.extent || top === this.lastRail) return
    this.lastRail = top
    const fraction = top / this.extent
    const scroller = this.view.scrollDOM
    const max = scroller.scrollHeight - scroller.clientHeight
    const target = fraction <= 0 ? 0 : fraction >= 1 ? max : fraction < this.progress
      ? this.anchor * fraction / this.progress
      : this.anchor + (max - this.anchor) * (fraction - this.progress) / (1 - this.progress)
    scroller.scrollTop = target
    this.previousTop = scroller.scrollTop
    this.previousMax = max
  }

  destroy() {
    this.observer?.disconnect()
    this.view.scrollDOM.removeEventListener("scroll", this.sync)
    this.rail.removeEventListener("scroll", this.fromRail)
    this.rail.remove()
  }
})
