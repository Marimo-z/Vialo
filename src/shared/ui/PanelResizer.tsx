import { useCallback, useEffect, useRef } from "react"
import { t } from "../i18n"
import { panelSizes } from "../lib/panelLayout"
import { persistPreference } from "../../features/workspace/session"
import { useWorkspace } from "../../features/workspace/store"

export function PanelResizer({ panel, width, max }: { panel: keyof typeof panelSizes; width: number; max: number }) {
  const { min, initial } = panelSizes[panel]
  const sign = panel === "sidebar" ? 1 : -1
  const drag = useRef<{ id: number; x: number; width: number } | null>(null)

  function resize(value: number) {
    const next = Math.max(min, Math.min(max, value))
    const state = useWorkspace.getState()
    if (panel === "sidebar") state.setSidebarWidth(next)
    else state.setAiPanelWidth(next)
  }
  const finish = useCallback(() => {
    if (!drag.current) return
    drag.current = null
    document.body.classList.remove("is-resizing", `is-resizing-${panel}`)
    persistPreference()
  }, [panel])
  useEffect(() => {
    window.addEventListener("blur", finish)
    return () => { window.removeEventListener("blur", finish); finish() }
  }, [finish])

  return <div
    role="separator" aria-label={t(panel === "sidebar" ? "sidebar" : "aiPanel")} aria-orientation="vertical"
    aria-controls={`${panel}-panel`} aria-valuenow={width} aria-valuemin={min} aria-valuemax={max}
    data-tip={t("resizePanelHint")} tabIndex={0} className={panel === "sidebar" ? "sidebar-resizer" : "ai-panel-resizer"}
    onPointerDown={(event) => {
      if (event.button !== 0 || drag.current) return
      event.preventDefault()
      event.currentTarget.setPointerCapture(event.pointerId)
      drag.current = { id: event.pointerId, x: event.clientX, width }
      document.body.classList.add("is-resizing", `is-resizing-${panel}`)
    }}
    onPointerMove={(event) => {
      const start = drag.current
      if (start?.id === event.pointerId) resize(start.width + sign * (event.clientX - start.x))
    }}
    onLostPointerCapture={finish}
    onDoubleClick={() => { resize(initial); persistPreference() }}
    onKeyDown={(event) => {
      const step = event.shiftKey ? 48 : 16
      const next = { ArrowLeft: width - sign * step, ArrowRight: width + sign * step, Home: min, End: max }[event.key]
      if (next === undefined) return
      event.preventDefault()
      resize(next)
      persistPreference()
    }}
  />
}
