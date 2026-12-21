import { Decoration, EditorView, WidgetType } from "@codemirror/view"
import { GUIDE_ID, guideContent } from "../../app/guide"
import { currentLang, t } from "../../shared/i18n"
import { useWorkspace } from "../workspace/store"

class CopyExample extends WidgetType {
  constructor(readonly code: string, readonly label: string) { super() }

  toDOM() {
    const button = document.createElement("button")
    button.type = "button"
    button.className = "status-chip"
    button.textContent = t("guideCopy")
    button.setAttribute("aria-label", t("guideCopy") + " · " + this.label)
    button.onclick = async () => {
      try {
        await navigator.clipboard.writeText(this.code)
        useWorkspace.getState().setToast(t("aiCopied"))
      } catch {
        useWorkspace.getState().setToast(t("aiCopyFailed"))
      }
    }
    return button
  }
}

export function guideExamples(text: string) {
  const guide = guideContent(t("markdownGuide"))
  if (guide.text !== text) return []
  const widgets = guide.copies.map(({ pos, code, label }) =>
    Decoration.widget({ widget: new CopyExample(code, label), side: 1 }).range(pos))
  return EditorView.decorations.of(Decoration.set(widgets))
}

// Keep the built-in reader out of filesystem-backed tab/session data.
export function guidePosition(id: string, view?: EditorView) {
  if (id !== GUIDE_ID) return null
  const key = "vialo.guide.scroll." + currentLang()
  try {
    if (view) {
      localStorage.setItem(key, JSON.stringify({ cursor: view.state.selection.main.head, scrollTop: view.scrollDOM.scrollTop }))
      return null
    }
    const data = JSON.parse(localStorage.getItem(key) ?? "null")
    if (!data || !Number.isInteger(data.cursor) || !Number.isFinite(data.scrollTop)) return null
    return { cursor: Number(data.cursor), scrollTop: Math.max(0, Number(data.scrollTop)) }
  } catch {
    return null
  }
}
