import { useSyncExternalStore } from "react"
import { documents } from "../docs"
import { editorBridge } from "../editor/bridge"
import { activeMarks } from "../editor/format"
import { t } from "../i18n"
import { useWorkspace } from "../store"

export function FormatToolbar() {
  const visible = useWorkspace((state) => state.toolbarVisible)
  const activeId = useWorkspace((state) => state.activeId)
  const cursorHead = useSyncExternalStore(
    (listener) => documents.subscribe(listener),
    () => documents.get(activeId)?.cursorHead ?? 0,
    () => 0,
  )
  const text = useSyncExternalStore(
    (listener) => documents.subscribe(listener),
    () => documents.get(activeId)?.text ?? "",
    () => "",
  )

  if (!visible) return null

  const view = editorBridge.current?.view
  const marks = view ? activeMarks(view) : { bold: false, italic: false, strike: false, code: false, heading: 0 }
  // Touch store fields so selection/doc changes re-render the pressed state.
  void cursorHead
  void text

  return (
    <div className="format-toolbar">
      <button
        className={marks.heading === 1 ? "is-on" : undefined}
        onClick={() => editorBridge.current?.heading(1)}
        title={t("heading1")}
        type="button"
      >
        H1
      </button>
      <button
        className={marks.heading === 2 ? "is-on" : undefined}
        onClick={() => editorBridge.current?.heading(2)}
        title={t("heading2")}
        type="button"
      >
        H2
      </button>
      <button
        className={marks.heading === 3 ? "is-on" : undefined}
        onClick={() => editorBridge.current?.heading(3)}
        title={t("heading3")}
        type="button"
      >
        H3
      </button>
      <span className="toolbar-sep" />
      <button
        className={marks.bold ? "is-on" : undefined}
        onClick={() => editorBridge.current?.bold()}
        title={t("bold")}
        type="button"
      >
        B
      </button>
      <button
        className={marks.italic ? "is-on" : undefined}
        onClick={() => editorBridge.current?.italic()}
        title={t("italic")}
        type="button"
      >
        I
      </button>
      <button
        className={marks.strike ? "is-on" : undefined}
        onClick={() => editorBridge.current?.strike()}
        title={t("strike")}
        type="button"
      >
        S
      </button>
      <button
        className={marks.code ? "is-on" : undefined}
        onClick={() => editorBridge.current?.code()}
        title={t("inlineCode")}
        type="button"
      >
        {"<>"}
      </button>
      <button onClick={() => editorBridge.current?.link()} title={t("insertLink")} type="button">
        Link
      </button>
      <span className="toolbar-sep" />
      <button onClick={() => editorBridge.current?.bullet()} title={t("bulletList")} type="button">
        •
      </button>
      <button onClick={() => editorBridge.current?.ordered()} title={t("orderedList")} type="button">
        1.
      </button>
      <button onClick={() => editorBridge.current?.task()} title={t("taskList")} type="button">
        [ ]
      </button>
      <button onClick={() => editorBridge.current?.quote()} title={t("quote")} type="button">
        {">"}
      </button>
      <button onClick={() => editorBridge.current?.rule()} title={t("horizontalRule")} type="button">
        —
      </button>
    </div>
  )
}
