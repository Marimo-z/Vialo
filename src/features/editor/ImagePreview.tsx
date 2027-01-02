import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { api } from "../../shared/api"
import { documents, type Doc } from "../../shared/docs"
import { t } from "../../shared/i18n"
import { isImage } from "../../shared/textFiles"
import { baseName, parentDir, pathStartsWith, samePath, workspacePath } from "../../shared/lib/paths"
import { anchorFromPoint, type MenuAnchor } from "../../shared/lib/placeMenu"
import { FloatingMenu } from "../../shared/ui/FloatingMenu"
import { useWorkspace } from "../workspace/store"
import { browseImage, copyPath, reveal } from "../workspace/workspace"
import "./imagePreview.css"

type Position = { zoom: number | null; x: number; y: number }
const positions = new WeakMap<Doc, { path: string; pos: Position }>()
const fit: Position = { zoom: null, x: 0, y: 0 }
const clamp = (value: number, bound: number) => Math.max(-bound, Math.min(bound, value))

export default function ImagePreview({ id, path }: { id: string; path: string }) {
  const doc = documents.get(id)!
  const stage = useRef<HTMLDivElement>(null)
  const image = useRef<HTMLImageElement>(null)
  const drag = useRef<{ x: number; y: number } | null>(null)
  const [pos, setPos] = useState(() => {
    const saved = positions.get(doc)
    return saved?.path === path ? saved.pos : fit
  })
  const root = useWorkspace(state => state.root)
  const relative = workspacePath(root, path)
  const reverse = useWorkspace(state => state.fileSort.reverse)
  const directory = parentDir(path)
  const children = useWorkspace(state => {
    let node = state.tree
    while (node && !samePath(node.path, directory)) {
      node = node.children?.find(child => child.isDir && pathStartsWith(directory, child.path)) ?? null
    }
    return node?.children
  })
  const [fallback, setFallback] = useState<Awaited<ReturnType<typeof api.listDir>>>()
  useEffect(() => {
    if (children || !relative) return
    let cancelled = false
    api.listDir(directory).then(entries => {
      if (!cancelled) setFallback(entries)
    }).catch(() => { /* A standalone file may not grant directory access. */ })
    return () => { cancelled = true }
  }, [children, directory, relative])
  const siblings = useMemo(() => {
    const order = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" })
    const files = (children ?? fallback ?? []).filter(item => !item.isDir && isImage(item.path))
    files.sort((a, b) => order.compare(a.name, b.name))
    return reverse ? files.reverse() : files
  }, [children, fallback, reverse])
  const index = useMemo(() => siblings.findIndex(item => samePath(item.path, path)), [siblings, path])
  const canBrowse = index >= 0 && siblings.length > 1
  function step(delta: number) {
    if (canBrowse) browseImage(id, siblings[(index + delta + siblings.length) % siblings.length].path)
  }
  const [area, setArea] = useState({ w: 0, h: 0 })
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [source, setSource] = useState<{ url: string; bytes: number }>()
  const [error, setError] = useState("")
  const [menu, setMenu] = useState<MenuAnchor | null>(null)
  const ready = !!size.w && !!area.w
  const scale = pos.zoom ?? (ready ? Math.min(1, Math.max(1, area.w - 40) / size.w, Math.max(1, area.h - 40) / size.h) : 1)
  const x = clamp(pos.x, Math.max(0, (size.w * scale - area.w) / 2))
  const y = clamp(pos.y, Math.max(0, (size.h * scale - area.h) / 2))
  useEffect(() => { positions.set(doc, { path, pos }) }, [doc, path, pos])
  useLayoutEffect(() => {
    const focused = document.activeElement
    if (focused instanceof HTMLElement && focused.matches(".tree-main") &&
        focused.dataset.path && samePath(focused.dataset.path, path)) {
      stage.current?.focus({ preventScroll: true })
    }
    const observer = new ResizeObserver(([entry]) => setArea({ w: entry.contentRect.width, h: entry.contentRect.height }))
    observer.observe(stage.current!)
    return () => observer.disconnect()
  }, [path])
  useEffect(() => {
    let cancelled = false
    api.previewImage(path).then(([file, bytes]) => {
      if (!cancelled) setSource({ url: api.imageSrc(file), bytes })
    }).catch(reason => {
      if (!cancelled) setError(t(reason === "too-large" ? "tooLarge" : "badImage"))
    })
    return () => { cancelled = true }
  }, [path])

  function zoom(factor: number, px = 0, py = 0) {
    if (!ready) return
    const next = Math.min(8, Math.max(Math.min(0.1, scale), scale * factor))
    setPos({ zoom: next, x: px + (x - px) * next / scale, y: py + (y - py) * next / scale })
  }
  function report(message: string) {
    useWorkspace.getState().setToast(message)
    window.setTimeout(() => {
      if (useWorkspace.getState().toast === message) useWorkspace.getState().setToast(null)
    }, 2400)
  }
  async function copy() {
    const img = image.current
    if (!ready || !img) return
    if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined") return report(t("imageCopyFailed"))
    try {
      const png = new Promise<Blob>((resolve, reject) => {
        const canvas = document.createElement("canvas")
        canvas.width = size.w
        canvas.height = size.h
        canvas.getContext("2d")!.drawImage(img, 0, 0, size.w, size.h)
        canvas.toBlob(blob => blob ? resolve(blob) : reject(), "image/png")
      })
      await navigator.clipboard.write([new ClipboardItem({ "image/png": png })])
    } catch { report(t("imageCopyFailed")) }
  }
  useEffect(() => {
    const node = stage.current!
    function wheel(event: WheelEvent) {
      event.preventDefault()
      const rect = node.getBoundingClientRect()
      zoom(Math.exp(-clamp(event.deltaY * (event.deltaMode ? 16 : 1), 150) / 450),
        event.clientX - rect.left - rect.width / 2, event.clientY - rect.top - rect.height / 2)
    }
    function key(event: KeyboardEvent) {
      const state = useWorkspace.getState()
      if (state.activeId !== id || document.querySelector("dialog[open]") || state.dialog || state.settingsOpen || state.paletteOpen || state.aboutOpen ||
        state.shortcutsOpen || event.defaultPrevented || event.altKey || event.isComposing || menu ||
        (event.target instanceof Element && event.target.closest("input,textarea,select,[contenteditable=true],dialog"))) return
      if (!event.ctrlKey && !event.metaKey) {
        if (!canBrowse || event.shiftKey || event.repeat || !["ArrowLeft", "ArrowRight"].includes(event.key)) return
        if (event.target instanceof Element && event.target.closest(".sidebar, .ai-panel, [role=menu]")) return
        event.preventDefault()
        step(event.key === "ArrowLeft" ? -1 : 1)
        return
      }
      switch (event.key.toLowerCase()) {
        case "+": case "=": zoom(1.25); break
        case "-": zoom(0.8); break
        case "0": setPos(fit); break
        case "c": if (event.shiftKey) return; void copy(); break
        default: return
      }
      event.preventDefault()
    }
    node.addEventListener("wheel", wheel, { passive: false })
    window.addEventListener("keydown", key)
    return () => {
      node.removeEventListener("wheel", wheel)
      window.removeEventListener("keydown", key)
    }
  })
  const actual = () => setPos({ ...fit, zoom: 1 })
  const percent = Math.max(1, Math.round(scale * 100)) + "%"
  const ext = path.split(".").pop()!.toUpperCase()
  return <section className="image-preview" aria-label={baseName(path)}>
    <div className="format-toolbar image-tools">
      <button type="button" disabled={!ready} aria-label={t("imageZoomOut")} data-tip={t("imageZoomOut")} onClick={() => zoom(0.8)}>−</button>
      <output>{ready ? percent : "—"}</output>
      <button type="button" disabled={!ready} aria-label={t("imageZoomIn")} data-tip={t("imageZoomIn")} onClick={() => zoom(1.25)}>+</button>
      <button type="button" disabled={!ready} aria-pressed={pos.zoom === null} onClick={() => setPos(fit)}>{t("imageFit")}</button>
      <button type="button" disabled={!ready} data-tip={t("imageSize")} aria-pressed={pos.zoom === 1} onClick={actual}>1:1</button>
      {canBrowse && <>
        <button type="button" aria-label={t("previousImage")} data-tip={t("previousImage") + " (←)"} onClick={() => step(-1)}>‹</button>
        <button type="button" aria-label={t("nextImage")} data-tip={t("nextImage") + " (→)"} onClick={() => step(1)}>›</button>
      </>}
    </div>
    <div ref={stage} tabIndex={-1} className="image-stage" onDoubleClick={() => pos.zoom === null ? actual() : setPos(fit)}
      onContextMenu={event => { event.preventDefault(); setMenu(anchorFromPoint(event.clientX, event.clientY)) }}
      onPointerDown={event => {
        if (!ready || event.button !== 0) return
        event.currentTarget.focus({ preventScroll: true })
        event.currentTarget.setPointerCapture(event.pointerId)
        drag.current = { x: event.clientX - x, y: event.clientY - y }
      }}
      onPointerMove={event => {
        if (!drag.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return
        setPos({ zoom: scale, x: event.clientX - drag.current.x, y: event.clientY - drag.current.y })
      }}
      onLostPointerCapture={() => { drag.current = null }}>
      {error ? <p>{error}</p> : source && <img ref={image} alt={baseName(path)} draggable={false}
        crossOrigin="anonymous" src={source.url}
        className={/^(PNG|GIF|WEBP|SVG)$/.test(ext) ? "checkers" : ""}
        style={{ visibility: ready ? "visible" : "hidden", width: size.w * scale, height: size.h * scale,
          transform: 'translate(' + x + 'px,' + y + 'px)' }}
        onError={() => setError(t("badImage"))}
        onLoad={({ currentTarget: img }) => {
          if (!img.naturalWidth || !img.naturalHeight) setError(t("badImage"))
          else if (img.naturalWidth * img.naturalHeight > 40000000) setError(t("tooLarge"))
          else setSize({ w: img.naturalWidth, h: img.naturalHeight })
        }} />}
    </div>
    <footer className="statusbar"><span className="status-note">{baseName(path)}</span>
      <div className="status-right">
        <span>{ext}</span>
        {ready && <span>{size.w} × {size.h}</span>}
        {source && <span>{source.bytes < 1048576 ? Math.ceil(source.bytes / 1024) + " KB" : (source.bytes / 1048576).toFixed(2) + " MB"}</span>}
        {ready && <span>{percent}</span>}
      </div>
    </footer>
    {menu && <FloatingMenu anchor={menu} onClose={() => setMenu(null)}>
      <button disabled={!ready} onClick={() => { setMenu(null); void copy() }}>{t("imageCopy")}</button>
      <button onClick={() => { setMenu(null); void copyPath(path) }}>{t("copyPath")}</button>
      {relative && <button onClick={() => { setMenu(null); void copyPath(relative) }}>{t("copyRelativePath")}</button>}
      <button onClick={() => { setMenu(null); void reveal(path) }}>{t("revealLocation")}</button>
      <button onClick={() => { setMenu(null); void api.previewImage(path, true).catch(() => report(t("badImage"))) }}>{t("imageSystem")}</button>
    </FloatingMenu>}
  </section>
}
