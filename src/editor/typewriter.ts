import { ViewPlugin, type ViewUpdate } from "@codemirror/view"

/** Keep the caret near mid-viewport while typing; avoid fighting manual scroll/selection. */
export function typewriterExtension() {
  return ViewPlugin.fromClass(
    class {
      private frame = 0

      update(update: ViewUpdate) {
        // Recenter on edits. Selection-only moves only recenter when the caret
        // leaves the middle band, so arrow-key browsing does not constantly jump.
        if (update.docChanged) {
          this.queueCenter(update)
          return
        }
        if (!update.selectionSet || !update.state.selection.main.empty) return
        // Ignore tab restore / mode toggles so they can keep the saved viewport.
        if (!update.transactions.some((tr) => tr.isUserEvent("select"))) return
        const view = update.view
        const head = view.state.selection.main.head
        const coords = view.coordsAtPos(head)
        if (!coords) return
        const rect = view.scrollDOM.getBoundingClientRect()
        const mid = rect.top + rect.height / 2
        const band = rect.height * 0.22
        if (coords.top < mid - band || coords.bottom > mid + band) this.queueCenter(update)
      }

      private queueCenter(update: ViewUpdate) {
        const view = update.view
        const head = view.state.selection.main.head
        if (this.frame) cancelAnimationFrame(this.frame)
        this.frame = requestAnimationFrame(() => {
          this.frame = 0
          const coords = view.coordsAtPos(head)
          if (!coords) return
          const scroller = view.scrollDOM
          const rect = scroller.getBoundingClientRect()
          const target = coords.top - rect.top - rect.height / 2 + scroller.scrollTop
          const next = Math.max(0, target)
          if (Math.abs(scroller.scrollTop - next) < 1) return
          if (typeof scroller.scrollTo === "function") {
            scroller.scrollTo({ top: next, behavior: update.docChanged ? "auto" : "smooth" })
          } else {
            scroller.scrollTop = next
          }
        })
      }

      destroy() {
        if (this.frame) cancelAnimationFrame(this.frame)
      }
    },
  )
}
