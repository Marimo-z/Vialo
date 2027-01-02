import { useLayoutEffect, useRef, useState } from "react"
import { editorBridge } from "../../features/editor/bridge"
import { t } from "../i18n"

export function BackToTop({ id, split }: { id: string; split: boolean }) {
  const [visible, setVisible] = useState(false)
  const panes = useRef<HTMLElement[]>([])
  useLayoutEffect(() => {
    const editor = editorBridge.current?.view?.scrollDOM
    if (!editor) return
    const preview = editor.closest(".editor-split")?.querySelector<HTMLElement>(".preview-pane")
    panes.current = preview ? [editor, preview] : [editor]
    const update = () => setVisible(panes.current.some((pane) => pane.scrollTop > 320))
    update()
    for (const pane of panes.current) pane.addEventListener("scroll", update, { passive: true })
    return () => {
      for (const pane of panes.current) pane.removeEventListener("scroll", update)
    }
  }, [id, split])

  if (!visible) return null
  return (
    <button className="preview-top" type="button" data-tip={t("backToTop")} aria-label={t("backToTop")}
      onClick={() => {
        for (const pane of panes.current) pane.scrollTop = 0
      }}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M5 4h14M6 14l6-6 6 6M12 8v12" />
      </svg>
    </button>
  )
}
