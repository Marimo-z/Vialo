import type { EditorView } from "@codemirror/view"

/** Re-apply a raw scroll offset after CodeMirror finishes measuring decorations. */
export function applyScrollTop(view: EditorView, scrollTop: number) {
  const top = Math.max(0, scrollTop)
  const apply = () => {
    if (Math.abs(view.scrollDOM.scrollTop - top) > 0.5) view.scrollDOM.scrollTop = top
  }
  apply()
  view.requestMeasure({
    read: () => top,
    write: (value) => {
      if (Math.abs(view.scrollDOM.scrollTop - value) > 0.5) view.scrollDOM.scrollTop = value
    },
  })
  requestAnimationFrame(apply)
}
