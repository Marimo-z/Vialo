import { WidgetType, type EditorView } from "@codemirror/view"

export class TaskWidget extends WidgetType {
  constructor(readonly checked: boolean, readonly from: number, readonly readOnly = false) {
    super()
  }
  eq(other: TaskWidget) {
    return other.checked === this.checked && other.from === this.from && other.readOnly === this.readOnly
  }
  toDOM(view: EditorView) {
    const input = document.createElement("input")
    input.type = "checkbox"
    input.className = "vp-task"
    input.checked = this.checked
    input.disabled = this.readOnly || view.state.readOnly
    input.addEventListener("mousedown", (event) => event.preventDefault())
    input.addEventListener("change", () => {
      if (view.state.readOnly || this.readOnly) return
      const current = view.state.doc.sliceString(this.from, this.from + 3)
      const next = current.toLowerCase().includes("x") ? "[ ]" : "[x]"
      view.dispatch({ changes: { from: this.from, to: this.from + 3, insert: next } })
    })
    return input
  }
  ignoreEvent() {
    return true
  }
}

export class BulletWidget extends WidgetType {
  eq(_other: BulletWidget) {
    return true
  }
  toDOM() {
    const span = document.createElement("span")
    span.className = "vp-bullet"
    span.textContent = "•"
    return span
  }
  ignoreEvent() {
    return false
  }
}

export class NumberWidget extends WidgetType {
  constructor(readonly label: string) {
    super()
  }
  eq(other: NumberWidget) {
    return other.label === this.label
  }
  toDOM() {
    const span = document.createElement("span")
    span.className = "vp-number"
    span.textContent = this.label
    return span
  }
  ignoreEvent() {
    return false
  }
}
