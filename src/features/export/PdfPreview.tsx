import { optionsFor, papers as paper } from "./formats"
import { invoke } from "@tauri-apps/api/core"
import { useEffect, useRef, useState } from "react"
import { createRoot } from "react-dom/client"
import { errorMessage, type ExportResult } from "../../shared/api"
import { t } from "../../shared/i18n"
import { FontPicker } from "../settings/FontPicker"
import { LINE_HEIGHT_PRESETS, MONO_FONT_PRESETS } from "../settings/appearance"
import type { Layout, UpdatePage } from "./pdf"
import type { PdfPreferences } from "./pdfPreferences"
import "./pdfPreview.css"

const margins = { top: 16, bottom: 16, left: 18, right: 18 }
const sides = { top: "pdfTop", bottom: "pdfBottom", left: "pdfLeft", right: "pdfRight" } as const
const flags = { title: "pdfTitle", date: "pdfDate", numbers: "pdfNumbers" } as const
const mono = { default: "fontDefault", cascadiacode: "fontCascadia", consolas: "fontConsolas", jetbrains: "fontJetBrains" } as const
type Config = PdfPreferences & typeof margins & { paper: keyof typeof paper }
type Job = { id: number; count: number; config: Config }
type Props = { title: string; initial: Config; update: UpdatePage; reveal: string; close: (result?: ExportResult) => void }

function Margin({ value, min, onChange }: { value: number; min: number; onChange: (n: number) => void }) {
  const [draft, setDraft] = useState<string>()
  return <input type="number" min={min} max={50} value={draft ?? value} onFocus={e => e.target.select()}
    onChange={e => {
      const raw = e.target.value
      setDraft(raw)
      if (raw && e.target.validity.valid) onChange(Number(raw))
    }}
    onBlur={() => {
      if (draft) onChange(Math.max(min, Math.min(50, Math.round(Number(draft)))))
      setDraft(undefined)
    }} />
}

function Page({ job, index, fail, ready }: { job: Job; index: number; fail: (text: string) => void; ready: (id: number) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)
  const [src, setSrc] = useState("")
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { rootMargin: "600px" })
    observer.observe(ref.current!)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    if (!visible) return
    let active = true
    let url = ""
    invoke<ArrayBuffer>("pdf_page", { id: job.id, index }).then(bytes => {
      if (!active) return
      url = URL.createObjectURL(new Blob([bytes], { type: "image/png" }))
      setSrc(url)
    }).catch(e => { if (active) fail(errorMessage(e)) })
    return () => {
      active = false
      URL.revokeObjectURL(url)
      setSrc("")
    }
  }, [visible, job.id, index, fail])
  const [width, height] = paper[job.config.paper]
  return <div className="pdf-sheet" ref={ref} style={{ aspectRatio: width + "/" + height }}>
    {src && <img src={src} alt={t("pdfPage").replace("{n}", String(index + 1))}
      onLoad={() => ready(job.id)} onError={() => fail(t("pdfPreview") + " · " + t("pdfRetry"))} />}
    <span>{index + 1} / {job.count}</span>
  </div>
}

function Preview({ title, initial, update, reveal, close }: Props) {
  const [config, set] = useState(initial)
  const [job, setJob] = useState<Job>()
  const [ready, setReady] = useState(0)
  const [saving, setSaving] = useState(false)
  const [error, fail] = useState("")
  const [zoom, setZoom] = useState(100)
  const queue = useRef(Promise.resolve())
  const active = useRef(0)
  const dialog = useRef<HTMLDialogElement>(null)
  const busy = job?.config !== config || job.id !== ready
  function change(patch: Partial<Config>) {
    fail("")
    const next = { ...config, ...patch }
    if (next.title || next.date) next.top = Math.max(next.top, 12)
    if (next.numbers) next.bottom = Math.max(next.bottom, 12)
    set(next)
  }

  useEffect(() => {
    dialog.current!.showModal()
    return () => {
      if (active.current) void invoke("release_pdf", { id: active.current })
    }
  }, [])

  // A WebView can print only one snapshot at a time. Coalesce rapid changes
  // and discard superseded files before allowing a save.
  useEffect(() => {
    let stale = false
    const timer = window.setTimeout(() => {
      queue.current = queue.current.then(async () => {
        if (stale) return
        const [width, height] = paper[config.paper]
        const { top, bottom, left, right } = config
        const layout: Layout = { width, height, top, bottom, left, right }
        const labels = { title: config.title ? title : "", date: config.date ? new Date().toLocaleDateString() : "", numbers: config.numbers }
        await update(config, labels, layout)
        if (stale) return
        const [id, count] = await invoke<[number, number]>("preview_pdf", { layout, labels })
        if (stale) return void invoke("release_pdf", { id })
        active.current = id
        fail("")
        setJob({ id, count, config })
      }).catch(e => { if (!stale) fail(errorMessage(e)) })
    }, 220)
    return () => { stale = true; clearTimeout(timer) }
  }, [config, title, update])

  async function save() {
    if (busy || saving || error) return
    setSaving(true)
    try {
      const result = await invoke<ExportResult | null>("export_pdf", {
        reveal,
        title: t("exportPdf"), suggestedName: title.replace(/[\\/:*?"<>|]/g, "_") + ".pdf", id: job.id,
      })
      if (result) close(result)
    } catch (e) {
      fail(errorMessage(e))
    } finally { setSaving(false) }
  }

  return <dialog className="pdf-dialog" ref={dialog} aria-labelledby="pdf-heading"
    onCancel={e => { e.preventDefault(); if (!saving) close() }}>
    <header>
      <strong id="pdf-heading">{t("pdfPreview")}</strong><span data-tip={title}>{title}</span>
      <div className="pdf-zoom">
        <button disabled={zoom <= 50} onClick={() => setZoom(zoom - 25)}>−</button>
        <button onClick={() => setZoom(100)}>{zoom}%</button>
        <button disabled={zoom >= 200} onClick={() => setZoom(zoom + 25)}>+</button>
      </div>
    </header>
    <div className="pdf-canvas" aria-busy={busy}>
      <div style={{ width: zoom + "%" }}>
        {job && Array.from({ length: job.count }, (_, i) =>
          <Page key={job.id + "-" + i} job={job} index={i} ready={setReady} fail={fail} />)}
      </div>
    </div>
    <aside className="pdf-controls">
      <section>
        <label>{t("pdfPaper")}<select value={config.paper} onChange={e => change({ paper: e.target.value as Config["paper"] })}>
          {Object.entries(paper).map(([name, size]) => <option value={name} key={name}>{name} · {size.join(" × ")}</option>)}
        </select></label>
        <h4>{t("pdfMargins")} <small>mm</small></h4>
        <div className="pdf-margins">
          {(Object.keys(sides) as (keyof typeof sides)[]).map(key => {
            const min = (key === "top" && (config.title || config.date)) || (key === "bottom" && config.numbers) ? 12 : 0
            return <label key={key}>{t(sides[key])}
              <Margin value={config[key]} min={min} onChange={n => { if (n !== config[key]) change({ [key]: n }) }} />
            </label>
          })}
        </div>
      </section>
      <section>
        <h4>{t("pdfLabels")}</h4>
        {(Object.keys(flags) as (keyof typeof flags)[]).map(key => <label key={key}>{t(flags[key])}
          <input type="checkbox" checked={config[key]} onChange={e => change({ [key]: e.target.checked })} /></label>)}
      </section>
      <section>
        <h4>{t("pdfType")}</h4>
        <FontPicker value={config.editorFont} onChange={editorFont => change({ editorFont })} />
        <label>{t("monoFont")}<select value={config.monoFont} onChange={e => change({ monoFont: e.target.value })}>
          {MONO_FONT_PRESETS.map(id => <option key={id} value={id}>{t(mono[id])}</option>)}
        </select></label>
        <label>{t("fontSize")}<input type="range" min={14} max={32} value={config.fontSize}
          onChange={e => change({ fontSize: Number(e.target.value) })} /><output>{config.fontSize} px</output></label>
        <label>{t("lineHeight")}<select value={config.lineHeight} onChange={e => change({ lineHeight: Number(e.target.value) })}>
          {LINE_HEIGHT_PRESETS.map(n => <option key={n}>{n}</option>)}
        </select></label>
      </section>
      <button className="ghost" onClick={() => { fail(""); set({ ...initial }) }}>{t("pdfReset")}</button>
    </aside>
    <footer>
      {error ? <><span role="alert" data-tip={error}>{error}</span><button className="secondary" onClick={() => change({})}>{t("pdfRetry")}</button></>
        : <span role="status">{busy ? t("pdfPreparing") : job.count + " " + t("pdfPages")}</span>}
      <button className="ghost" disabled={saving} onClick={() => close()}>{t("cancel")}</button>
      <button className="primary" disabled={busy || !!error || saving} onClick={save}>{t("exportPdf")}</button>
    </footer>
  </dialog>
}

export function previewPdf(title: string, prefs: PdfPreferences, update: UpdatePage, reveal: string) {
  const host = document.createElement("div")
  document.body.append(host)
  const root = createRoot(host)
  return new Promise<ExportResult | undefined>(resolve => {
    const { paper, top, bottom, left, right } = optionsFor("pdf")
    root.render(<Preview reveal={reveal} title={title} initial={{ ...prefs, top: prefs.title || prefs.date ? Math.max(12, top) : top, bottom: prefs.numbers ? Math.max(12, bottom) : bottom, left, right, paper }} update={update} close={resolve} />)
  }).finally(() => { root.unmount(); host.remove() })
}
