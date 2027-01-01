import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react"
import { TranslationCard } from "./TranslationCard"
import { editorSnapshot } from "./apply"
import { useAiSession } from "./session"
import { IconBold, IconInlineCode, IconItalic, IconLink, IconStrike } from "../editor/toolbarIcons"
import { activeMarks } from "../editor/format"
import { editorBridge } from "../editor/bridge"
import { t } from "../../shared/i18n"
import { setAiPanelOpen } from "../settings/prefs"
import { activeReadOnly, useWorkspace } from "../workspace/store"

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
  const [card, setCard] = useState<{ range: typeof selection; text: string; id: typeof activeId } | null>(null)
  const translating = !!card && card.range === selection && card.id === activeId
  useEffect(() => {
    if (!box || !translating) setCard(null)
  }, [box, translating])
  const bar = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!translating) return
    const outside = (event: PointerEvent) => {
      if (!bar.current?.contains(event.target as Node)) setBox(null)
    }
    document.addEventListener("pointerdown", outside, true)
    return () => document.removeEventListener("pointerdown", outside, true)
  }, [translating])
  const dragging = useRef(false)
  const dismissed = useRef<typeof selection>(null)

  useEffect(() => {
    const view = editorBridge.current?.view
    if (!view || !activeId) {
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
      if (dragging.current) return
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(place)
    }
    const startDrag = () => {
      cancelAnimationFrame(frame)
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
    window.addEventListener("blur", finishDrag)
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
      window.removeEventListener("blur", finishDrag)
      window.removeEventListener("resize", schedule)
      window.removeEventListener("keydown", dismiss)
    }
  }, [activeId, selection, readOnlyMode])

  useLayoutEffect(() => {
    const element = bar.current
    const bounds = editorBridge.current?.view?.scrollDOM.getBoundingClientRect()
    if (!element || !bounds || !box) return
    element.style.maxWidth = Math.max(0, bounds.width - 10) + "px"
    if (translating && selection) {
      if (!element.contains(document.activeElement)) element.focus({ preventScroll: true })
      const view = editorBridge.current?.view
      const start = view?.coordsAtPos(selection.from)
      const end = view?.coordsAtPos(selection.to)
      const position = () => {
        const height = element.offsetHeight
        const top = start && start.top - height - 8 >= bounds.top
          ? start.top - height - 8 : (end?.bottom ?? box.top) + 8
        element.style.top = Math.max(bounds.top + 4, Math.min(top, bounds.bottom - height - 4)) + "px"
      }
      element.style.maxHeight = Math.max(0, bounds.height - 8) + "px"
      position()
      const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(position)
      observer?.observe(element)
      element.style.left = Math.max(bounds.left + 4, Math.min(box.left, bounds.right - element.offsetWidth - 6)) + "px"
      return () => observer?.disconnect()
    }
    const left = Math.max(bounds.left + 4, Math.min(box.left, bounds.right - element.offsetWidth - 6))
    element.style.left = left + "px"
  }, [box, busy, translating, selection])

  const view = editorBridge.current?.view
  if (!box || !view || !selection || selection.empty) return null
  if (translating) return <div ref={bar} className="selection-translation"
    style={{ left: box.left, top: box.top }} tabIndex={-1}
    onBlur={event => {
      if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setBox(null)
    }}>
    <TranslationCard text={card.text} close={() => {
      dismissed.current = selection
      setBox(null)
      view.focus()
    }} />
  </div>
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
      {!readOnlyMode && formats.map(({ key, icon: Icon, label, active }) => (
        <button key={key} type="button" data-tip={label} aria-label={label} aria-pressed={active}
          onClick={() => {
            editorBridge.current?.[key]()
            view.focus()
          }}>
          <Icon />
        </button>
      ))}
      {!readOnlyMode && <span className="toolbar-sep" />}
      <button type="button" onClick={() => {
        const text = view.state.sliceDoc(selection.from, selection.to).trim()
        if (text) setCard({ range: selection, text, id: activeId })
      }}>{t("aiTranslate")}</button>
      {!busy && !readOnlyMode && (
        <>
          <button onClick={() => polish("polish")} type="button">{t("aiPolish")}</button>
          <button onClick={() => polish("concise")} type="button">{t("aiPolishConcise")}</button>
          <button onClick={continueWriting} type="button">{t("aiBarContinue")}</button>
        </>
      )}
    </div>
  )
}
