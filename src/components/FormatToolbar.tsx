import { editorBridge } from "../editor/bridge"
import { t } from "../i18n"
import { useWorkspace } from "../store"

export function FormatToolbar() {
  const visible = useWorkspace((state) => state.toolbarVisible)
  if (!visible) return null

  return (
    <div className="format-toolbar">
      <button onClick={() => editorBridge.current?.heading(1)} title={t("heading1")} type="button">
        H1
      </button>
      <button onClick={() => editorBridge.current?.heading(2)} title={t("heading2")} type="button">
        H2
      </button>
      <button onClick={() => editorBridge.current?.heading(3)} title={t("heading3")} type="button">
        H3
      </button>
      <span className="toolbar-sep" />
      <button onClick={() => editorBridge.current?.bold()} title={t("bold")} type="button">
        B
      </button>
      <button onClick={() => editorBridge.current?.italic()} title={t("italic")} type="button">
        I
      </button>
      <button onClick={() => editorBridge.current?.strike()} title={t("strike")} type="button">
        S
      </button>
      <button onClick={() => editorBridge.current?.code()} title={t("inlineCode")} type="button">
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
