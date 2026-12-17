import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react"
import { editorSnapshot } from "../ai/apply"
import { useAiSession } from "../ai/session"
import { IconBold, IconInlineCode, IconItalic, IconLink, IconStrike } from "./toolbarIcons"
import { activeMarks } from "../editor/format"
import { editorBridge } from "../editor/bridge"
import { t } from "../i18n"
import { setAiPanelOpen } from "../prefs"
import { activeReadOnly, useWorkspace } from "../store"

type Box = { left: number; top: number }

export function SelectionAiBar() {
  const activeId = useWorkspace((state) => state.activeId)
  const busy = useAiSession((state) => state.busy)
  const readOnlyMode = useWorkspace(activeReadOnly)
  const selection = useSyncExternalStore(editorBridge.subscribe, () => {
    const range = editorBridge.current?.view?.state.selection.main
    return range && !range.empty ? range : null
  }, () => null)
  const [box, setBox] = useState<Box | null>(null)
  const bar = useRef<HTMLDivElement>(null)
  const dragging = useRef(false)
  const dismissed = useRef<typeof selection>(null)

  useEffect(() => {
    const view = editorBridge.current?.view
    if (!view || !activeId || readOnlyMode) {
      setBox(null)
      return
    }
    const scroller = view.scrollDOM
    let frame = 0
    const place = () => {
      const range = view.state.selection.main
      const focused = view.hasFocus || bar.current?.contains(document.activeElement)
      if (dragging.current || range === dismissed.current || range.empty || !focused || view.composing) {
        setBox(null)
        return
      }
      const rect = scroller.getBoundingClientRect()
      const start = view.coordsAtPos(range.from)
      const end = view.coordsAtPos(range.to)
      if (!start || !end || end.bottom < rect.top || start.top > rect.bottom) {
        setBox(null)
        return
      }
      const above = start.top - rect.top >= 44
      const edge = above ? start : end
      if (!above && end.bottom + 44 > rect.bottom) {
        setBox(null)
        return
      }
      setBox({ left: edge.left, top: above ? start.top - 40 : end.bottom + 5 })
    }
    const schedule = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(place)
    }
    const startDrag = () => {
      dragging.current = true
      setBox(null)
    }
    const finishDrag = () => {
      if (!dragging.current) return
      dragging.current = false
      schedule()
    }
    const dismiss = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing) return
      if (bar.current?.contains(document.activeElement)) view.focus()
      dismissed.current = view.state.selection.main
      setBox(null)
    }
    schedule()
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule)
    resize?.observe(scroller)
    scroller.addEventListener("pointerdown", startDrag)
    scroller.addEventListener("scroll", schedule, { passive: true })
    view.contentDOM.addEventListener("focus", schedule)
    view.contentDOM.addEventListener("blur", schedule)
    window.addEventListener("pointerup", finishDrag)
    window.addEventListener("pointercancel", finishDrag)
    window.addEventListener("resize", schedule)
    window.addEventListener("keydown", dismiss)
    return () => {
      resize?.disconnect()
      cancelAnimationFrame(frame)
      scroller.removeEventListener("pointerdown", startDrag)
      scroller.removeEventListener("scroll", schedule)
      view.contentDOM.removeEventListener("focus", schedule)
      view.contentDOM.removeEventListener("blur", schedule)
      window.removeEventListener("pointerup", finishDrag)
      window.removeEventListener("pointercancel", finishDrag)
      window.removeEventListener("resize", schedule)
      window.removeEventListener("keydown", dismiss)
    }
  }, [activeId, selection, readOnlyMode])

  useLayoutEffect(() => {
    const element = bar.current
    const bounds = editorBridge.current?.view?.scrollDOM.getBoundingClientRect()
    if (!element || !bounds || !box) return
    element.style.maxWidth = Math.max(0, bounds.width - 10) + "px"
    const left = Math.max(bounds.left + 4, Math.min(box.left, bounds.right - element.offsetWidth - 6))
    element.style.left = left + "px"
  }, [box, busy])

  const view = editorBridge.current?.view
  if (!box || !view || readOnlyMode || !selection || selection.empty) return null
  const marks = activeMarks(view)
  const formats = [
    { key: "bold", icon: IconBold, label: t("bold"), active: marks.bold },
    { key: "italic", icon: IconItalic, label: t("italic"), active: marks.italic },
    { key: "strike", icon: IconStrike, label: t("strike"), active: marks.strike },
    { key: "code", icon: IconInlineCode, label: t("inlineCode"), active: marks.code },
    { key: "link", icon: IconLink, label: t("insertLink"), active: undefined },
  ] as const

  function polish(kind: "polish" | "concise") {
    const snapshot = editorSnapshot()
    if (!snapshot.selection.trim()) return
    setAiPanelOpen(true)
    void useAiSession.getState().runPolish(kind, snapshot)
  }

  function continueWriting() {
    const snapshot = editorSnapshot()
    if (!snapshot.selection.trim()) return
    setAiPanelOpen(true)
    void useAiSession.getState().continueWriting(snapshot)
  }

  return (
    <div
      ref={bar}
      aria-label={t("menuFormat")}
      className="selection-ai-bar"
      onMouseDown={(event) => event.preventDefault()}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget) && !view.hasFocus) setBox(null)
      }}
      role="toolbar"
      style={{ left: box.left, top: box.top }}
    >
      {formats.map(({ key, icon: Icon, label, active }) => (
        <button key={key} type="button" title={label} aria-label={label} aria-pressed={active}
          onClick={() => {
            editorBridge.current?.[key]()
            view.focus()
          }}>
          <Icon />
        </button>
      ))}
      {!busy && (
        <>
          <span className="toolbar-sep" />
          <button onClick={() => polish("polish")} type="button">{t("aiPolish")}</button>
          <button onClick={() => polish("concise")} type="button">{t("aiPolishConcise")}</button>
          <button onClick={continueWriting} type="button">{t("aiBarContinue")}</button>
        </>
      )}
    </div>
  )
}
