import { isolateHistory } from "@codemirror/commands"
import { EditorSelection, MapMode, StateEffect, StateField, type Extension } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { inCode } from "./writing"

const PAIRS: Record<string, string> = {
  "(": ")", "[": "]", "{": "}", '"': '"', "'": "'", "`": "`", "*": "*", _: "_",
  "（": "）", "【": "】", "《": "》", "“": "”", "‘": "’", "「": "」", "『": "』",
}

// Only skip or delete closing characters inserted by this extension.
const addCloser = StateEffect.define<number>()
const closingPunctuation = new Set(Object.values(PAIRS))
const closers = StateField.define<{ positions: number[]; fresh?: number }>({
  create: () => ({ positions: [] }),
  update(current, transaction) {
    if (!transaction.docChanged && !transaction.selection) return current
    let fresh: number | undefined
    const head = transaction.newSelection.main.head
    const next = current.positions.map((pos) => transaction.changes.mapPos(pos, 1, MapMode.TrackAfter))
      .filter((pos): pos is number => pos !== null && pos >= head && pos < transaction.newDoc.length)
    for (const effect of transaction.effects) {
      if (effect.is(addCloser)) {
        fresh = effect.value
        next.push(fresh)
      }
    }
    return { positions: next, fresh }
  },
})

export function autoPair(): Extension {
  return [
    closers,
    EditorView.domEventObservers({
      compositionend(event, view) {
        // WebView2 commits full-width punctuation as a composition. Let CodeMirror
        // finish reading the native selection before touching the document.
        const text = event.data
        if (!text || text.length !== 1 || text.charCodeAt(0) < 128 || (!PAIRS[text] && !closingPunctuation.has(text))) return
        const target = event.target
        if (target !== view.contentDOM) return
        const composingDoc = view.state.doc
        queueMicrotask(() => {
          if (view.state.doc !== composingDoc || !view.dom.isConnected) return
          const { state } = view
          const { head, empty } = state.selection.main
          const tracked = state.field(closers, false)
          if (!tracked || !view.hasFocus || view.composing || state.readOnly || !empty || !head ||
              state.selection.ranges.length !== 1 || state.sliceDoc(head - 1, head) !== text) return
          const next = state.sliceDoc(head, head + 1)
          if (tracked.positions.includes(head) && next === text) {
            view.dispatch({ changes: { from: head, to: head + 1 }, userEvent: "input.type.compose" })
          } else if (PAIRS[text] && next !== PAIRS[text] && !/[\p{L}\p{N}]/u.test(next) &&
              state.sliceDoc(Math.max(0, head - 2), head - 1) !== "\\") {
            view.dispatch({
              changes: { from: head, insert: PAIRS[text] },
              selection: { anchor: head },
              effects: addCloser.of(head),
              userEvent: "input.type.compose",
            })
          }
        })
      },
    }),
    EditorView.inputHandler.of((view, from, to, text) => {
      const { state } = view
      const selection = state.selection.main
      if (state.readOnly || view.composing || text.length !== 1 || state.selection.ranges.length !== 1 ||
          from !== selection.from || to !== selection.to) return false
      const close = PAIRS[text]
      const next = state.doc.sliceString(to, to + 1)
      const previous = state.doc.sliceString(Math.max(0, from - 1), from)
      // A third marker on an otherwise empty line completes a rule. Consume
      // only our two generated closers, never characters supplied by the user.
      if (selection.empty && (text === "*" || text === "_") && previous === text) {
        const line = state.doc.lineAt(from)
        const prefix = line.text.slice(0, from - line.from).trimStart()
        if (prefix === text.repeat(2) && line.to === from + 2 &&
            line.text.endsWith(text.repeat(2)) && state.field(closers).fresh === from &&
            state.field(closers).positions.includes(from + 1)) {
          view.dispatch({ changes: { from, to: line.to, insert: text }, selection: { anchor: from + 1 }, userEvent: "input.type" })
          return true
        }
        if (prefix.length >= 3 && prefix === text.repeat(prefix.length) && from === line.to) return false
      }
      if (selection.empty && text === next && state.field(closers).positions.includes(to)) {
        // A second star opens strong emphasis. Three backticks start a literal fence.
        const double = state.field(closers).fresh === from && previous === text && (text === "*" || text === "_") &&
          state.doc.sliceString(Math.max(0, from - 2), from) !== text.repeat(2)
        if (!double) {
          view.dispatch({ selection: { anchor: to + 1 } })
          return true
        }
      }
      if (text === " " && previous === "*" && next === "*" && state.field(closers).positions.includes(from) &&
          /^\s*\*$/.test(state.doc.lineAt(from).text.slice(0, from - state.doc.lineAt(from).from))) {
        view.dispatch({ changes: { from, to: from + 1, insert: " " }, selection: { anchor: from + 1 }, userEvent: "input.type" })
        return true
      }
      if (!close || previous === "\\") return false
      if (selection.empty) {
        if (inCode(state, from) && /[*_`'"]/.test(text)) return false
        if ((text === "'" || text === "_") && /[\p{L}\p{N}]/u.test(previous)) return false
        if (text === "`" && previous === "`") return false
        if (/[\p{L}\p{N}]/u.test(next)) return false
        view.dispatch({
          annotations: isolateHistory.of("full"),
          changes: { from, to, insert: text + close },
          selection: { anchor: from + 1 },
          effects: addCloser.of(from + 1),
          userEvent: "input.type",
          scrollIntoView: true,
        })
        return true
      }
      view.dispatch({
        changes: [{ from, insert: text }, { from: to, insert: close }],
        selection: EditorSelection.range(selection.anchor + 1, selection.head + 1),
        effects: addCloser.of(to + 1),
        userEvent: "input.format",
      })
      return true
    }),
    EditorView.domEventHandlers({
      keydown(event, view) {
        if (event.key !== "Backspace" || event.isComposing || view.composing || view.state.readOnly ||
            event.metaKey || event.ctrlKey || event.altKey) return false
        const { state } = view
        const { from, empty } = state.selection.main
        if (!empty || !from || !state.field(closers).positions.includes(from)) return false
        const before = state.doc.sliceString(from - 1, from)
        if (PAIRS[before] !== state.doc.sliceString(from, from + 1)) return false
        view.dispatch({
          changes: { from: from - 1, to: from + 1 },
          selection: { anchor: from - 1 },
          userEvent: "delete.backward",
        })
        event.preventDefault()
        return true
      },
    }),
  ]
}
