import { ViewPlugin, type ViewUpdate } from "@codemirror/view"

export function typewriterExtension() {
  return ViewPlugin.fromClass(
    class {
      update(update: ViewUpdate) {
        if (!update.selectionSet && !update.docChanged) return
        const view = update.view
        const head = view.state.selection.main.head
        const coords = view.coordsAtPos(head)
        if (!coords) return
        const scroller = view.scrollDOM
        const rect = scroller.getBoundingClientRect()
        const target = coords.top - rect.top - rect.height / 2 + scroller.scrollTop
        scroller.scrollTop = Math.max(0, target)
      }
    },
  )
}
