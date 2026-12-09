import { useSyncExternalStore } from "react"
import { documents } from "../docs"
import { editorBridge } from "../editor/bridge"
import { activeMarks } from "../editor/format"
import { t } from "../i18n"
import { toggleAiPanel } from "../prefs"
import { useWorkspace } from "../store"
import { TipButton } from "./Tip"

export function FormatToolbar() {
  const visible = useWorkspace((state) => state.toolbarVisible)
  const aiPanelOpen = useWorkspace((state) => state.aiPanelOpen)
  const readOnlyMode = useWorkspace((state) => state.readOnlyMode)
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
    <div className={readOnlyMode ? "format-toolbar is-readonly" : "format-toolbar"} aria-disabled={readOnlyMode || undefined}>
      <TipButton
        className={marks.heading === 1 ? "is-on" : undefined}
        onClick={() => {
          if (readOnlyMode) return
          editorBridge.current?.heading(1)
        }}
        placement="bottom"
        tip={t("heading1")}
      >
        H1
      </TipButton>
      <TipButton
        className={marks.heading === 2 ? "is-on" : undefined}
        onClick={() => editorBridge.current?.heading(2)}
        placement="bottom"
        tip={t("heading2")}
      >
        H2
      </TipButton>
      <TipButton
        className={marks.heading === 3 ? "is-on" : undefined}
        onClick={() => editorBridge.current?.heading(3)}
        placement="bottom"
        tip={t("heading3")}
      >
        H3
      </TipButton>
      <span className="toolbar-sep" />
      <TipButton
        className={marks.bold ? "is-on" : undefined}
        onClick={() => editorBridge.current?.bold()}
        placement="bottom"
        tip={t("bold")}
      >
        B
      </TipButton>
      <TipButton
        className={marks.italic ? "is-on" : undefined}
        onClick={() => editorBridge.current?.italic()}
        placement="bottom"
        tip={t("italic")}
      >
        I
      </TipButton>
      <TipButton
        className={marks.strike ? "is-on" : undefined}
        onClick={() => editorBridge.current?.strike()}
        placement="bottom"
        tip={t("strike")}
      >
        S
      </TipButton>
      <TipButton
        className={marks.code ? "is-on" : undefined}
        onClick={() => editorBridge.current?.code()}
        placement="bottom"
        tip={t("inlineCode")}
      >
        {"<>"}
      </TipButton>
      <TipButton onClick={() => editorBridge.current?.link()} placement="bottom" tip={t("insertLink")}>
        Link
      </TipButton>
      <span className="toolbar-sep" />
      <TipButton onClick={() => editorBridge.current?.bullet()} placement="bottom" tip={t("bulletList")}>
        •
      </TipButton>
      <TipButton onClick={() => editorBridge.current?.ordered()} placement="bottom" tip={t("orderedList")}>
        1.
      </TipButton>
      <TipButton onClick={() => editorBridge.current?.task()} placement="bottom" tip={t("taskList")}>
        [ ]
      </TipButton>
      <TipButton onClick={() => editorBridge.current?.quote()} placement="bottom" tip={t("quote")}>
        {">"}
      </TipButton>
      <TipButton onClick={() => editorBridge.current?.rule()} placement="bottom" tip={t("horizontalRule")}>
        —
      </TipButton>
      <span className="toolbar-sep" />
      <TipButton onClick={() => editorBridge.current?.pickImage()} placement="bottom" tip={t("insertImage")}>
        Img
      </TipButton>
      <TipButton onClick={() => editorBridge.current?.insertTable()} placement="bottom" tip={t("insertTable")}>
        Tbl
      </TipButton>
      <TipButton onClick={() => editorBridge.current?.insertCodeBlock()} placement="bottom" tip={t("insertCodeBlock")}>
        {"</>"}
      </TipButton>
      <TipButton onClick={() => editorBridge.current?.insertMathBlock()} placement="bottom" tip={t("insertMathBlock")}>
        ∑
      </TipButton>
      <div className="format-toolbar-right">
        <TipButton
          className={aiPanelOpen ? "is-on" : undefined}
          onClick={() => toggleAiPanel()}
          placement="bottom"
          tip={`${t("aiPanel")} (Ctrl+Shift+A)`}
        >
          AI
        </TipButton>
      </div>
    </div>
  )
}
