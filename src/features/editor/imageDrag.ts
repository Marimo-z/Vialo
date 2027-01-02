import {dockAt,previewDock,type Dock} from "../workspace/dock"
import type { PointerEvent as ReactPointerEvent } from "react"
import { t } from "../../shared/i18n"
import { baseName, parentDir, pathStartsWith, samePath } from "../../shared/lib/paths"
import { isImage, isPlain } from "../../shared/textFiles"
import { markdownLink, relativeUrl } from "../knowledge/knowledge"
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

export function linkForClipboard(note: string | null | undefined, file: string, dotSlash: boolean) {
  if (!note || isPlain(note) || /^[a-z]:/i.exec(note)?.[0].toLowerCase() !== /^[a-z]:/i.exec(file)?.[0].toLowerCase()) return null
  return isImage(file) ? imageReference(note, file, dotSlash) : markdownLink(note, file)
}

// Native file drops are handled by Tauri. Internal drags use pointer capture
// so WebView2 and WKWebView do not need HTML5 file dragging enabled.
export function startImageDrag(event: ReactPointerEvent<HTMLDivElement>, move?: (path: string, dir: string) => void, open?: (file:string,dock:Dock)=>void) {
  if (event.button !== 0 || !event.isPrimary) return
  const button = (event.target as Element).closest<HTMLButtonElement>(".tree-main")
  const file = button?.dataset.path ?? ""
  if (!button || !file) return
  const tree = event.currentTarget
  const root = useWorkspace.getState().root
  const image = isImage(file) && button.dataset.directory !== "true"
  if (!image && !move) return
  let highlight: Element | undefined
  function folder(e: PointerEvent) {
    if (!move || !root || useWorkspace.getState().root !== root) return
    const hit = document.elementFromPoint(e.clientX, e.clientY)
    if (!hit || !tree.contains(hit)) return
    const row = hit.closest(".tree-row, .tree-root")
    const path = row?.matches(".tree-root") ? root :
      row?.querySelector<HTMLElement>('.tree-main[data-directory="true"]')?.dataset.path
    if (row && path && !samePath(parentDir(file), path) && !pathStartsWith(path, file)) return { row, path }
  }
  const { clientX, clientY, pointerId } = event
  const id = useWorkspace.getState().activeId
  const controller = new AbortController()
  const options = { signal: controller.signal, capture: true }
  let ghost: HTMLDivElement | undefined
  let cancelled = false
  let frame = 0
  function clearFeedback() {
    cancelAnimationFrame(frame)
    highlight?.classList.remove("is-drop-target")
    if(ghost)previewDock()
    ghost?.remove()
  }
  function cleanup() {
    controller.abort()
    clearFeedback()
  }
  function target(e: PointerEvent) {
    if (!image) return
    const state = useWorkspace.getState()
    const tab = state.tabs.find(item => item.id === id)
    const view = editorBridge.current?.view
    if (!tab || state.activeId !== id || !view || view.state.readOnly || activeReadOnly(state) ||
        isPlain(tab.path ?? tab.recoveredFrom) || !view.dom.contains(document.elementFromPoint(e.clientX, e.clientY))) return
    const pos = view.posAtCoords({ x: e.clientX, y: e.clientY })
    if (pos != null) return { tab, view, pos }
  }
  function pane(e: PointerEvent) {
    if(!open||button?.dataset.directory==="true"||useWorkspace.getState().root!==root)return
    const dock=dockAt(e.clientX,e.clientY)
    // Preserve inline image insertion in the active editor. Its tab rail opens a preview.
    if(image && !dock?.rail && target(e))return
    return dock
  }
  function showDestination(e: PointerEvent) {
    if (!ghost || cancelled || !tree.isConnected) return
    const dest = folder(e)
    if (highlight !== dest?.row) {
      highlight?.classList.remove("is-drop-target")
      highlight = dest?.row
      highlight?.classList.add("is-drop-target")
    }
    const dock=dest?undefined:pane(e)
    previewDock(dock)
    ghost.classList.toggle("is-moving", !!dest)
    ghost.classList.toggle("can-drop", !!dest || (!!dock && !dock.blocked) || !!target(e))
    const rect = tree.getBoundingClientRect()
    if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) return
    const delta = e.clientY < rect.top + 24 ? -8 : e.clientY > rect.bottom - 24 ? 8 : 0
    if (delta && tree.scrollHeight > tree.clientHeight) {
      frame = requestAnimationFrame(() => {
        const start = tree.scrollTop
        tree.scrollTop += delta
        if (tree.scrollTop !== start) showDestination(e)
      })
    }
  }
  window.addEventListener("pointermove", e => {
    if (cancelled || e.pointerId !== pointerId) return
    if (!ghost) {
      if (Math.hypot(e.clientX - clientX, e.clientY - clientY) < 6) return
      ghost = document.createElement("div")
      ghost.className = "image-drag-label"
      ghost.textContent = baseName(file)
      document.body.append(ghost)
      button.setPointerCapture(pointerId)
    }
    ghost.style.transform = 'translate(' + (e.clientX + 12) + 'px,' + (e.clientY + 12) + 'px)'
    cancelAnimationFrame(frame)
    showDestination(e)
  }, options)
  window.addEventListener("pointerup", e => {
    if (e.pointerId !== pointerId) return
    cleanup()
    if (!ghost) return
    const stop = (click: MouseEvent) => { click.preventDefault(); click.stopPropagation() }
    button.addEventListener("click", stop, { capture: true, once: true })
    setTimeout(() => button.removeEventListener("click", stop, true), 0)
    if (cancelled || !button.isConnected) return
    const dest = folder(e)
    if (dest) { move?.(file, dest.path); return }
    const dock=pane(e)
    if(dock){if(!dock.blocked)open?.(file,dock);return}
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
  window.addEventListener("keydown", e => {
    if (e.key !== "Escape" || !ghost) return
    // Keep capture until pointerup to consume the synthetic click after Escape.
    cancelled = true
    clearFeedback()
    e.preventDefault()
  }, options)
}
