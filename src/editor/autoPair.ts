import { EditorSelection, type Extension } from "@codemirror/state"
import { EditorView } from "@codemirror/view"

const PAIRS: Record<string, string> = {
  "(": ")",
  "[": "]",
  "{": "}",
  '"': '"',
  "'": "'",
  "`": "`",
  "*": "*",
  _: "_",
}

const OPENS = new Set(Object.keys(PAIRS))
const CLOSES = new Set(Object.values(PAIRS))

export function autoPair(): Extension {
  return [
    EditorView.inputHandler.of((view, from, to, text) => {
      if (text.length !== 1 || !OPENS.has(text)) return false
      const close = PAIRS[text]
      const selection = view.state.selection.main
      if (from !== selection.from || to !== selection.to) return false
      if (selection.empty) {
        const next = view.state.doc.sliceString(to, to + 1)
        if (text === next && CLOSES.has(text)) {
          view.dispatch({ selection: { anchor: to + 1 } })
          return true
        }
        view.dispatch({
          changes: { from, to, insert: text + close },
          selection: { anchor: from + 1 },
        })
        return true
      }
      const selected = view.state.doc.sliceString(selection.from, selection.to)
      view.dispatch({
        changes: { from: selection.from, to: selection.to, insert: text + selected + close },
        selection: EditorSelection.range(selection.from + 1, selection.to + 1),
      })
      return true
    }),
    EditorView.domEventHandlers({
      keydown(event, view) {
        if (event.key !== "Backspace" || event.metaKey || event.ctrlKey || event.altKey) return false
        const selection = view.state.selection.main
        if (!selection.empty || selection.from === 0) return false
        const before = view.state.doc.sliceString(selection.from - 1, selection.from)
        const after = view.state.doc.sliceString(selection.from, selection.from + 1)
        if (!OPENS.has(before) || PAIRS[before] !== after) return false
        view.dispatch({
          changes: { from: selection.from - 1, to: selection.from + 1, insert: "" },
          selection: { anchor: selection.from - 1 },
        })
        event.preventDefault()
        return true
      },
    }),
  ]
}
