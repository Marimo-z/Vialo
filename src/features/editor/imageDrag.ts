import type { PointerEvent as ReactPointerEvent } from "react"
import { t } from "../../shared/i18n"
import { baseName } from "../../shared/lib/paths"
import { isImage, isPlain } from "../../shared/textFiles"
import { relativeUrl } from "../knowledge/knowledge"
import { activeReadOnly, useWorkspace } from "../workspace/store"
import { editorBridge } from "./bridge"

export function imageReference(note: string, file: string, dotSlash: boolean) {
  const alt = baseName(file).replace(/\.[^.]+$/, "").replace(/[[\]\\]/g, "\\$&").replace(/[\r\n]/g, " ")
  const drive = (path: string) => /^[a-z]:/i.exec(path)?.[0].toLowerCase()
  if (drive(file) && drive(file) !== drive(note)) {
    const absolute = file.slice(2).split(/[\\/]/).map(part => encodeURIComponent(part).replace(/\(/g, "%28").replace(/\)/g, "%29")).join("/")
    return "![" + alt + "](file:///" + file.slice(0, 2) + absolute + ")"
  }
  const url = relativeUrl(note, file)
  return "![" + alt + "](" + (dotSlash && !url.startsWith("../") ? "./" : "") + url + ")"
}

// Native file drops are handled by Tauri. Internal drags use pointer capture
// so WebView2 and WKWebView do not need HTML5 file dragging enabled.
export function startImageDrag(event: ReactPointerEvent<HTMLDivElement>) {
  if (event.button !== 0 || !event.isPrimary) return
  const button = (event.target as Element).closest<HTMLButtonElement>(".tree-main")
  const file = button?.dataset.path
  if (!button || !file || !isImage(file) || button.dataset.directory === "true") return
  const { clientX, clientY, pointerId } = event
  const id = useWorkspace.getState().activeId
  const controller = new AbortController()
  const options = { signal: controller.signal, capture: true }
  let ghost: HTMLDivElement | undefined
  function cleanup() {
    controller.abort()
    ghost?.remove()
  }
  function target(e: PointerEvent) {
    const state = useWorkspace.getState()
    const tab = state.tabs.find(item => item.id === id)
    const view = editorBridge.current?.view
    if (!tab || state.activeId !== id || !view || view.state.readOnly || activeReadOnly(state) ||
        isPlain(tab.path ?? tab.recoveredFrom) || !view.dom.contains(document.elementFromPoint(e.clientX, e.clientY))) return
    const pos = view.posAtCoords({ x: e.clientX, y: e.clientY })
    if (pos != null) return { tab, view, pos }
  }
  window.addEventListener("pointermove", e => {
    if (e.pointerId !== pointerId) return
    if (!ghost) {
      if (Math.hypot(e.clientX - clientX, e.clientY - clientY) < 6) return
      ghost = document.createElement("div")
      ghost.className = "image-drag-label"
      ghost.textContent = baseName(file)
      document.body.append(ghost)
      button.setPointerCapture(pointerId)
    }
    ghost.style.transform = 'translate(' + (e.clientX + 12) + 'px,' + (e.clientY + 12) + 'px)'
    ghost.classList.toggle("can-drop", !!target(e))
  }, options)
  window.addEventListener("pointerup", e => {
    if (e.pointerId !== pointerId) return
    cleanup()
    if (!ghost) return
    const stop = (click: MouseEvent) => { click.preventDefault(); click.stopPropagation() }
    button.addEventListener("click", stop, { capture: true, once: true })
    setTimeout(() => button.removeEventListener("click", stop, true), 0)
    const drop = target(e)
    if (!drop) return
    const { view, tab, pos } = drop
    if (!tab.path) {
      useWorkspace.getState().setToast(t("saveBeforeImage"))
      setTimeout(() => useWorkspace.getState().setToast(null), 2500)
      return
    }
    const line = view.state.doc.lineAt(pos)
    let insert = imageReference(tab.path, file, useWorkspace.getState().imageDotSlash)
    if (line.text.trim() && pos === line.from) insert += "\n\n"
    else if (line.text.trim() && pos === line.to) insert = "\n\n" + insert
    view.dispatch({ changes: { from: pos, insert }, selection: { anchor: pos + insert.length }, userEvent: "input.drop" })
    view.focus()
  }, options)
  window.addEventListener("pointercancel", cleanup, options)
  window.addEventListener("blur", cleanup, { signal: controller.signal })
  window.addEventListener("keydown", e => { if (e.key === "Escape") cleanup() }, options)
}
