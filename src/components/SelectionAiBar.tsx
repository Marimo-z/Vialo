import { useEffect, useState, useSyncExternalStore } from "react"
import { useAiSession } from "../ai/session"
import { documents } from "../docs"
import { editorBridge } from "../editor/bridge"
import { t } from "../i18n"
import { setAiPanelOpen } from "../prefs"
import { useWorkspace } from "../store"

type Box = { left: number; top: number }

export function SelectionAiBar() {
  const activeId = useWorkspace((state) => state.activeId)
  const readOnlyMode = useWorkspace((state) => state.readOnlyMode)
  const cursorHead = useSyncExternalStore(
    (listener) => documents.subscribe(listener),
    () => documents.get(activeId)?.cursorHead ?? -1,
    () => -1,
  )
  const [box, setBox] = useState<Box | null>(null)

  useEffect(() => {
    const place = () => {
      const view = editorBridge.current?.view
      if (!view || !activeId || !view.hasFocus) {
        setBox((prev) => (prev ? null : prev))
        return
      }
      const selection = view.state.selection.main
      if (selection.empty) {
        setBox((prev) => (prev ? null : prev))
        return
      }
      const coords = view.coordsAtPos(selection.from)
      const scroller = view.scrollDOM.getBoundingClientRect()
      if (!coords || coords.bottom < scroller.top || coords.top > scroller.bottom) {
        setBox((prev) => (prev ? null : prev))
        return
      }
      const left = Math.max(8, Math.min(coords.left, window.innerWidth - 240))
      let top = coords.top - 38
      if (top < 8) top = coords.bottom + 6
      setBox((prev) => (prev && prev.left === left && prev.top === top ? prev : { left, top }))
    }
    place()
    const scroller = editorBridge.current?.view?.scrollDOM
    scroller?.addEventListener("scroll", place, { passive: true })
    window.addEventListener("resize", place)
    return () => {
      scroller?.removeEventListener("scroll", place)
      window.removeEventListener("resize", place)
    }
  }, [activeId, cursorHead])

  if (!box || readOnlyMode) return null

  function selectedText() {
    const view = editorBridge.current?.view
    if (!view) return null
    const selection = view.state.selection.main
    if (selection.empty) return null
    const text = view.state.doc.sliceString(selection.from, selection.to)
    if (!text.trim()) {
      useWorkspace.getState().setToast(t("aiNoSelection"))
      return null
    }
    return {
      text,
      document: view.state.doc.toString(),
      cursor: selection.from,
      range: { from: selection.from, to: selection.to },
    }
  }

  function polish(kind: "polish" | "concise") {
    const snap = selectedText()
    if (!snap) return
    setAiPanelOpen(true)
    void useAiSession.getState().runPolish(kind, snap.text, snap.document, snap.cursor, snap.range)
  }

  function continueWriting() {
    const snap = selectedText()
    if (!snap) return
    setAiPanelOpen(true)
    void useAiSession.getState().continueWriting({
      selection: snap.text,
      document: snap.document,
      cursor: snap.cursor,
      range: snap.range,
    })
  }

  return (
    <div
      className="selection-ai-bar"
      onMouseDown={(event) => event.preventDefault()}
      role="toolbar"
      style={{ left: box.left, top: box.top }}
    >
      <button onClick={() => polish("polish")} type="button">
        {t("aiPolish")}
      </button>
      <button onClick={() => polish("concise")} type="button">
        {t("aiPolishConcise")}
      </button>
      <button onClick={continueWriting} type="button">
        {t("aiBarContinue")}
      </button>
    </div>
  )
}
