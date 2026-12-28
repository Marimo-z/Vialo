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
    // Measure only the anchors touched by the search. During ordinary scrolling
    // their content offsets stay constant even though their screen rects move.
    const offsets = new Map<number, number>()
    const preview = pane
    const view = editor
    const documentNote = note
    const byLine = (line: number) => precedingIndex(blocks.length, i => blocks[i].line <= line)

    function previewTop(index: number) {
      if (!index) return 0
      if (index >= blocks.length) return preview.scrollHeight
      let offset = offsets.get(index)
      if (offset === undefined) {
        const rect = preview.getBoundingClientRect()
        const scale = preview.offsetHeight ? rect.height / preview.offsetHeight : 1
        offset = (blocks[index].element.getBoundingClientRect().top - rect.top) / scale + preview.scrollTop
        offsets.set(index, offset)
      }
      return offset
    }

    function editorTop(index: number) {
      if (!index) return 0
      const line = blocks[index]?.line
      const doc = view.state.doc
      if (!line || line > doc.lines) return scroller.scrollHeight
      return view.documentPadding.top + view.lineBlockAt(doc.line(line).from).top
    }

    // Move the reading point from the top to the bottom of the viewport
    // throughout the scroll. Both panes reach their ends without a final snap.
    function read(source: HTMLElement, top: (index: number) => number) {
      const height = source.scrollHeight
      const range = height - source.clientHeight
      if (range <= 0) return
      const scroll = source.scrollTop
      const y = scroll < 0.5 ? 0 : scroll >= range - 0.5 ? height : scroll * height / range
      let index: number
      if (y >= height) {
        index = blocks.length - 1
      } else if (source === scroller) {
        const block = view.lineBlockAtHeight(Math.max(0, y - view.documentPadding.top))
        index = byLine(view.state.doc.lineAt(block.from).number)
      } else {
        index = precedingIndex(blocks.length, i => top(i) <= y)
      }
      const start = top(index)
      const fraction = y >= height ? 1 : Math.max(0, Math.min(1, (y - start) / Math.max(1, top(index + 1) - start)))
      desired = { line: blocks[index].line, fraction }
      positions.set(documentNote, desired)
    }

    function write(target: HTMLElement, top: (index: number) => number) {
      if (!desired) return
      const index = byLine(desired.line)
      const start = top(index)
      const y = start + desired.fraction * (top(index + 1) - start)
      const height = target.scrollHeight
      if (height <= target.clientHeight) return
      const offset = y * (height - target.clientHeight) / height
      if (Math.abs(target.scrollTop - offset) >= 0.5) target.scrollTop = offset
    }

    function update() {
      frame = 0
      if (editorBridge.current?.getDocument()?.id !== id) return
      if (fromPreview && (paused.current || !sync)) {
        fromPreview = false
        read(preview, previewTop)
        if (sync) write(scroller, editorTop)
      } else {
        if (sync && !paused.current) read(scroller, editorTop)
        write(preview, previewTop)
      }
    }

    function schedule() {
      if (!frame) frame = requestAnimationFrame(update)
    }
    function previewScrolled() {
      // A follower's scroll event must never drive a second layout pass.
      if (sync && !paused.current) return
      fromPreview = true
      schedule()
    }
    function pause() {
      paused.current = true
    }
    function resume() {
      if (!sync) return
      fromPreview = false
      paused.current = false
    }
    function navigateEditor() {
      resume()
      if (sync) schedule()
    }
    function editorScrolled() {
      if (sync && !paused.current) schedule()
    }
    function navigate(event: KeyboardEvent) {
      if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End"].includes(event.key)) resume()
    }
    function invalidate() {
      offsets.clear()
      schedule()
    }
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(invalidate)
    article.addEventListener("load", invalidate, true)
    resize?.observe(pane)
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
    scroller.addEventListener("vialo-navigate", navigateEditor)
    if (!sync && !desired) read(scroller, editorTop)
    if (!sync || paused.current) write(preview, previewTop)
    else schedule()
    return () => {
      cancelAnimationFrame(frame)
      resize?.disconnect()
      article.removeEventListener("load", invalidate, true)
      pane.removeEventListener("scroll", previewScrolled)
      scroller.removeEventListener("scroll", editorScrolled)
      for (const event of ["wheel", "touchmove", "pointerdown"]) {
        pane.removeEventListener(event, pause)
        scroller.removeEventListener(event, resume)
      }
      pane.removeEventListener("keydown", pause)
      scroller.removeEventListener("keydown", navigate)
      scroller.removeEventListener("beforeinput", resume)
      scroller.removeEventListener("vialo-navigate", navigateEditor)
    }
  }, [id, html, sync, paneRef, articleRef])
  return paused
}
