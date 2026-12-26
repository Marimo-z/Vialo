import { useLayoutEffect, useRef, type RefObject } from "react"
import { documents, type Doc } from "../../shared/docs"
import { editorBridge } from "./bridge"

type ReadingPosition = { line: number; fraction: number }
type Block = { line: number; element: HTMLElement }
const positions = new WeakMap<Doc, ReadingPosition>()

function precedingIndex(count: number, before: (index: number) => boolean) {
  let low = 0
  let high = count
  while (low < high) {
    const middle = (low + high) >>> 1
    if (before(middle)) low = middle + 1
    else high = middle
  }
  return Math.max(0, low - 1)
}

export function usePreviewScroll(
  id: string,
  html: string,
  sync: boolean,
  paneRef: RefObject<HTMLDivElement | null>,
  articleRef: RefObject<HTMLElement | null>,
) {
  // Detached scroll containers report zero. Capture offsets while mounted,
  // and only match unchanged, unambiguous tables within the same document.
  const horizontal = useRef(new Map<string, number>())
  useLayoutEffect(() => { horizontal.current.clear() }, [id])
  useLayoutEffect(() => {
    const article = articleRef.current
    if (!article || !html) return
    const unique = new Map<string, HTMLElement | null>()
    for (const table of article.querySelectorAll<HTMLElement>(".md-table-wrap")) {
      const key = JSON.stringify(Array.from(table.querySelectorAll("tr"), row =>
        Array.from(row.cells, cell => cell.textContent)))
      unique.set(key, unique.has(key) ? null : table)
    }
    const keys = new WeakMap<HTMLElement, string>()
    const previous = horizontal.current
    const offsets = horizontal.current = new Map<string, number>()
    for (const [key, table] of unique) {
      if (!table) continue
      keys.set(table, key)
      const left = previous.get(key)
      if (left) {
        table.scrollLeft = left
        offsets.set(key, table.scrollLeft)
      }
    }
    function rememberTable(event: Event) {
      if (!(event.target instanceof HTMLElement)) return
      const key = keys.get(event.target)
      if (key) offsets.set(key, event.target.scrollLeft)
    }
    article.addEventListener("scroll", rememberTable, true)
    return () => article.removeEventListener("scroll", rememberTable, true)
  }, [id, html, articleRef])
  const paused = useRef(false)
  useLayoutEffect(() => {
    paused.current = false
  }, [id, sync])

  useLayoutEffect(() => {
    const pane = paneRef.current
    const article = articleRef.current
    const editor = editorBridge.current?.view
    const note = documents.get(id)
    if (!pane || !article || !editor || !html || !note) return
    const blocks: Block[] = Array.from(article.querySelectorAll<HTMLElement>(":scope > [data-preview-line]"),
      (element) => ({ line: Number(element.dataset.previewLine), element }))
    if (!blocks.length) return
    const scroller = editor.scrollDOM
    let frame = 0
    let fromPreview = false
    let desired = positions.get(note)
    const top = (index: number) => blocks[index].element.getBoundingClientRect().top - pane.getBoundingClientRect().top + pane.scrollTop
    const height = (index: number) => index + 1 < blocks.length
      ? top(index + 1) - top(index)
      : blocks[index].element.getBoundingClientRect().height

    function remember() {
      if (!pane) return
      const index = precedingIndex(blocks.length, (i) => top(i) <= pane.scrollTop + 1)
      desired = {
        line: blocks[index].line,
        fraction: (pane.scrollTop - top(index)) / Math.max(1, height(index)),
      }
      if (note) positions.set(note, desired)
    }

    function restore() {
      if (!pane || !desired) return
      const { line } = desired
      const index = precedingIndex(blocks.length, (i) => blocks[i].line <= line)
      const target = top(index) + desired.fraction * height(index)
      if (Math.abs(target - pane.scrollTop) > 1) pane.scrollTop = target
    }

    function alignEditor() {
      if (!editor || !pane || !desired || editorBridge.current?.getDocument()?.id !== id) return
      const doc = editor.state.doc
      const { line, fraction } = desired
      const index = precedingIndex(blocks.length, (i) => blocks[i].line <= line)
      const start = editor.lineBlockAt(doc.line(Math.min(doc.lines, line)).from).top
      const next = blocks[index + 1]?.line
      const end = next && next <= doc.lines ? editor.lineBlockAt(doc.line(next).from).top : editor.contentHeight
      const target = editor.documentPadding.top + start + fraction * (end - start)
      if (pane.scrollTop < 2) scroller.scrollTop = 0
      else if (pane.scrollTop + pane.clientHeight >= pane.scrollHeight - 1) scroller.scrollTop = scroller.scrollHeight
      else if (Math.abs(scroller.scrollTop - target) > 1) scroller.scrollTop = target
    }

    function follow() {
      if (!editor || !pane || editorBridge.current?.getDocument()?.id !== id) return
      const doc = editor.state.doc
      const offset = Math.max(0, scroller.scrollTop - editor.documentPadding.top)
      const line = doc.lineAt(editor.lineBlockAtHeight(offset).from).number
      const index = precedingIndex(blocks.length, (i) => blocks[i].line <= line)
      const start = editor.lineBlockAt(doc.line(Math.min(doc.lines, blocks[index].line)).from).top
      const next = blocks[index + 1]?.line
      const end = next && next <= doc.lines ? editor.lineBlockAt(doc.line(next).from).top : editor.contentHeight
      const fraction = Math.max(0, Math.min(1, (offset - start) / Math.max(1, end - start)))
      desired = { line: blocks[index].line, fraction }
      if (scroller.scrollTop < 2) pane.scrollTop = 0
      else if (scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1) pane.scrollTop = pane.scrollHeight
      else restore()
      remember()
    }

    function schedule() {
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        if (sync && fromPreview) {
          fromPreview = false
          alignEditor()
        } else if (sync && !paused.current) follow()
        else restore()
      })
    }
    function previewScrolled() {
      remember()
      if (sync && paused.current) {
        fromPreview = true
        schedule()
      }
    }
    function pause() {
      paused.current = true
    }
    function resume() {
      fromPreview = false
      paused.current = false
      if (sync) schedule()
    }
    function editorScrolled() {
      if (sync && !paused.current) schedule()
    }
    function navigate(event: KeyboardEvent) {
      if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End"].includes(event.key)) resume()
    }
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule)
    resize?.observe(article)
    resize?.observe(scroller)
    pane.addEventListener("scroll", previewScrolled)
    scroller.addEventListener("scroll", editorScrolled)
    for (const event of ["wheel", "touchmove", "pointerdown"]) {
      pane.addEventListener(event, pause, { passive: true })
      scroller.addEventListener(event, resume, { passive: true })
    }
    pane.addEventListener("keydown", pause)
    scroller.addEventListener("keydown", navigate)
    scroller.addEventListener("beforeinput", resume)
    scroller.addEventListener("vialo-navigate", resume)
    if (!desired && !sync) follow()
    else if (!sync || paused.current) restore()
    else schedule()
    return () => {
      cancelAnimationFrame(frame)
      resize?.disconnect()
      pane.removeEventListener("scroll", previewScrolled)
      scroller.removeEventListener("scroll", editorScrolled)
      for (const event of ["wheel", "touchmove", "pointerdown"]) {
        pane.removeEventListener(event, pause)
        scroller.removeEventListener(event, resume)
      }
      pane.removeEventListener("keydown", pause)
      scroller.removeEventListener("keydown", navigate)
      scroller.removeEventListener("beforeinput", resume)
      scroller.removeEventListener("vialo-navigate", resume)
    }
  }, [id, html, sync, paneRef, articleRef])
  return paused
}
