import { EditorView, ViewPlugin, type ViewUpdate } from "@codemirror/view"

// Measure after CodeMirror has laid out the new selection and any block widgets.
// Never read coordinates synchronously from a plugin update.
const centerCaret = ViewPlugin.fromClass(class {
  private active = true
  private height = 0
  private resizeFrame = 0
  private pending = false
  private cancel = () => {
    this.pending = false
    cancelAnimationFrame(this.resizeFrame)
  }

  constructor(private view: EditorView) {
    view.scrollDOM.addEventListener("wheel", this.cancel, { passive: true })
    view.scrollDOM.addEventListener("pointerdown", this.cancel)
    this.measure(true)
  }

  update(update: ViewUpdate) {
    const { selection } = update.state
    if (!selection.main.empty || selection.ranges.length !== 1 || update.state.readOnly) {
      this.cancel()
      return
    }
    const follow = update.transactions.some(tr =>
      tr.isUserEvent("input") || tr.isUserEvent("delete") || tr.isUserEvent("undo") ||
      tr.isUserEvent("redo") || (tr.isUserEvent("select") && !tr.isUserEvent("select.pointer")))
    if (!follow && (update.selectionSet || update.docChanged)) this.cancel()
    if (follow || update.geometryChanged) this.measure(follow)
  }

  private measure(follow: boolean) {
    this.pending ||= follow
    this.view.requestMeasure({
      key: this,
      read: view => {
        const pane = view.scrollDOM
        const height = pane.clientHeight
        const { selection, readOnly } = view.state
        if (!this.active || !height || readOnly || !selection.main.empty || selection.ranges.length !== 1)
          return { height, delta: 0 }
        const cell = view.contentDOM.querySelector(".vp-table-wrap .is-cell-on")
        const rect = cell?.getBoundingClientRect() ?? view.coordsAtPos(selection.main.head, selection.main.assoc || 1)
        const delta = rect ? (rect.top + rect.bottom - height) / 2 - pane.getBoundingClientRect().top : 0
        return { height, delta }
      },
      write: ({ height, delta }, view) => {
        if (!this.active) return
        if (height !== this.height) {
          this.height = height
          view.dom.style.setProperty("--typewriter-half", height / 2 + "px")
          // Padding changes trigger CodeMirror's own scroll anchoring. Measure
          // the final caret after that pass, including on explicit mode changes.
          cancelAnimationFrame(this.resizeFrame)
          const selection = view.state.selection
          this.resizeFrame = requestAnimationFrame(() => {
            if (this.active && selection === view.state.selection && view.hasFocus) this.measure(true)
          })
          return
        }
        if (this.pending && Math.abs(delta) >= 1) view.scrollDOM.scrollTop += delta
        this.pending = false
      },
    })
  }

  destroy() {
    this.active = false
    cancelAnimationFrame(this.resizeFrame)
    this.view.scrollDOM.removeEventListener("wheel", this.cancel)
    this.view.scrollDOM.removeEventListener("pointerdown", this.cancel)
    this.view.dom.style.removeProperty("--typewriter-half")
  }
})

export function typewriterExtension() {
  return [EditorView.editorAttributes.of({ class: "is-typewriter" }), centerCaret]
}
