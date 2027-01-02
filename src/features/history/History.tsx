import { CloseButton } from "../../shared/ui/CloseButton"
import { useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { api, type NamedVersion, type VersionAction } from "../../shared/api"
import { historyDiff } from "./historyDiff"
import { flushCell } from "../editor/bridge"
import { TipButton } from "../../shared/ui/Tip"
import { htmlLang, t } from "../../shared/i18n"
import { useWorkspace } from "../workspace/store"
import { documents } from "../../shared/docs"
import { restoreVersion, saveActiveAs } from "../workspace/workspace"
import "./history.css"

type Snapshot = Awaited<ReturnType<typeof api.history>>

type Editor = { kind: "create"; text: string } | { kind: "edit" | "delete"; version: NamedVersion }

export function History({ id, path, current }: { id: string; path?: string | null; current: string }) {
  const lang = htmlLang()
  const title = t("historyTitle")
  const dialog = useRef<HTMLDialogElement>(null)
  const request = useRef(0)
  const [data, setData] = useState<Snapshot>()
  const [namedLimit,setNamedLimit] = useState(40)
  const [autoLimit,setAutoLimit] = useState(40)
  const [selected, select] = useState<number>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [compare, setCompare] = useState(true)
  const [listOpen, setListOpen] = useState(false)
  const [index, setIndex] = useState(0)
  const list = useRef<HTMLElement>(null)
  const back = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDetailsElement>(null)

  function showList(open: boolean) {
    setListOpen(open)
    requestAnimationFrame(() => {
      if (open) list.current?.querySelector<HTMLInputElement>("input:checked")?.focus()
      else back.current?.focus()
    })
  }
  const [editor, setEditor] = useState<Editor>()
  const [duplicate, setDuplicate] = useState(false)
  const [settings, setSettings] = useState(false)
  const [pending, setPending] = useState<Snapshot["limits"]>()
  const [removals, setRemovals] = useState(0)
  const day = useMemo(() => new Intl.DateTimeFormat(lang, { dateStyle: "medium" }), [lang])
  const clock = useMemo(() => new Intl.DateTimeFormat(lang, { timeStyle: "medium", hour12: false }), [lang])

  async function load(time?: number, limits?: Snapshot["limits"], file = path) {
    if (!file) return
    setDuplicate(false)
    const seq = ++request.current
    setBusy(true)
    setError("")
    select(time)
    setCompare(true)
    setIndex(0)
    try {
      const result = await api.history(file, time, limits)
      if (seq !== request.current) return
      setSettings(false)
      setPending(undefined)
      select(time ?? result.named?.[0]?.time ?? result.times[0])
      setNamedLimit(Math.max(40, result.named?.findIndex(v => v.time === time) + 1 || 0))
      setAutoLimit(Math.max(40, result.times.indexOf(time ?? -1) + 1))
      setData(result)
    } catch (err) {
      if (seq === request.current) setError(String(err))
    } finally {
      if (seq === request.current) setBusy(false)
    }
  }

  async function choose(time: number) {
    if (!path || !data) return
    showList(false)
    if (time === selected && !error) return
    const seq = ++request.current
    setBusy(true)
    setError("")
    setDuplicate(false)
    select(time)
    setIndex(0)
    setCompare(true)
    try {
      const text = await api.historyText(path, time)
      if (seq === request.current) setData({ ...data, text })
    } catch (err) {
      if (seq === request.current) setError(String(err))
    } finally {
      if (seq === request.current) setBusy(false)
    }
  }

  async function submitVersion(values: FormData) {
    if (!editor || busy) return
    const seq = ++request.current
    setBusy(true)
    setError("")
    try {
      let file = path
      if (!file) {
        if (useWorkspace.getState().activeId !== id || !(await saveActiveAs())) return
        file = useWorkspace.getState().tabs.find(tab => tab.id === id)?.path
        if (!file || seq !== request.current) return
      }
      const fields = {
        title: String(values.get("title") ?? "").trim() || new Date().toLocaleString(lang),
        description: String(values.get("description") ?? "").trim(),
      }
      let action: VersionAction
      if (editor.kind === "create") {
        // Save As can rewrite relative resource paths in the newly saved note.
        const text = path ? editor.text : documents.get(id)?.savedText ?? editor.text
        action = { kind: "create", ...fields, text }
      } else if (editor.kind === "edit") {
        action = { kind: "edit", ...fields, time: editor.version.time }
      } else {
        action = { kind: "delete", time: editor.version.time }
      }
      const result = await api.changeVersion(file, action)
      if (seq !== request.current) return
      setEditor(undefined)
      setCompare(false)
      await load(result.time ?? undefined, undefined, file)
      if (dialog.current?.open) setDuplicate(result.duplicate)
    } catch (err) {
      if (seq === request.current) setError(String(err))
    } finally {
      if (seq === request.current) setBusy(false)
    }
  }

  function openEditor(next?: Editor) {
    setDuplicate(false)
    setError("")
    setEditor(next)
  }

  const text = busy || error || settings ? null : data?.text
  const changes = useMemo(() => text != null && current !== text
    ? historyDiff(text, current) : null, [current, text])
  const times = data?.times ?? []
  const named = data?.named ?? []
  const version = named.find(item => item.time === selected)
  const bytes = named.reduce((sum, item) => sum + item.size, 0)
  const unit = bytes < 1024 ? 0 : bytes < 1024 ** 2 ? 1 : 2
  const size = (bytes / 1024 ** unit).toLocaleString(lang, { maximumFractionDigits: 1 }) + [" B", " KB", " MB"][unit]

  return <>
    <TipButton className="status-chip history-trigger" tip={title} aria-haspopup="dialog"
      onClick={async () => {
        const pending = flushCell(id)
        if (pending) await pending
        dialog.current?.showModal()
        if (path) void load()
      }}>
      <svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 4v4h4M3.3 8a7 7 0 1 1 .6 5.5M10 6v4l3 2"/>
      </svg>
      <span>{title}</span>
    </TipButton>
    {createPortal(<dialog className="version-history" ref={dialog} aria-label={title} onCancel={event => {
      if (menu.current?.open) {
        event.preventDefault()
        menu.current.open = false
        menu.current.querySelector("summary")?.focus()
        return
      }
      if (editor) {
        event.preventDefault()
        if (!busy) openEditor()
        return
      }
      if (!settings) return
      event.preventDefault()
      if (busy) return
      if (pending) setPending(undefined)
      else setSettings(false)
    }} onClose={() => {
      request.current++
      setEditor(undefined)
      setDuplicate(false)
      setData(undefined)
      select(undefined)
      setPending(undefined)
      setSettings(false)
      setCompare(true)
      setListOpen(false)
      setBusy(false)
      setError("")
    }}>
      <header>
        <strong>{title}</strong>
        <span data-tip={path ?? undefined}>{(path ?? t("untitled")).split(/[\\/]/).pop()}</span>
        {!settings && !editor && <button className="tool-primary" disabled={busy}
          onClick={() => openEditor({ kind: "create", text: documents.get(id)?.text ?? current })}>{t("historyCreate")}</button>}
        {!editor && path && <button disabled={!data || busy} aria-expanded={settings} onClick={() => {
          setSettings(!settings)
          setPending(undefined)
        }}>{settings ? (t("historyBack")) : (t("historyRetention"))}</button>}
        <CloseButton className="history-close" disabled={busy && !!editor} onClick={() => dialog.current?.close()} />
      </header>
      {error && <div role="alert" data-tip={error}>
        {error.includes("expired") ? (t("historyExpired")) : t("historyFailed")}
        {!editor && <button onClick={() => void load()}>{t("historyReload")}</button>}
      </div>}
      {duplicate && <div className="history-notice" role="status">{t("historyDuplicate")}</div>}
      {editor ? <form className="history-version-form" onSubmit={event => {
        event.preventDefault()
        void submitVersion(new FormData(event.currentTarget))
      }}>
        <h3>{editor.kind === "create" ? t("historyCreate") : editor.kind === "edit" ? t("historyEdit") : t("historyDelete")}</h3>
        {editor.kind === "delete" ? <>
          <strong>{editor.version.title}</strong>
          <p>{t("historyDeleteWarning")}</p>
        </> : <>
          {editor.kind === "create" && <p>{path ? t("historyCapture") : t("historySaveFirst")}</p>}
          <label>{t("historyName")}
            <input autoFocus disabled={busy} name="title" maxLength={120} placeholder={new Date().toLocaleString(lang)}
              defaultValue={editor.kind === "edit" ? editor.version.title : ""} />
          </label>
          <label>{t("historyDescription")}
            <textarea disabled={busy} name="description" maxLength={2000} rows={4}
              defaultValue={editor.kind === "edit" ? editor.version.description : ""} />
          </label>
        </>}
        <div>
          <button type="button" disabled={busy} onClick={() => openEditor()}>{t("cancel")}</button>
          <button disabled={busy} className={editor.kind === "delete" ? "history-danger" : "tool-primary"}>
            {editor.kind === "delete" ? t("historyDelete") : editor.kind === "edit" ? t("save") : path ? t("historyCreate") : t("saveAs")}
          </button>
        </div>
      </form> : settings && data && path ? <form onSubmit={event => {
        event.preventDefault()
        if (pending || busy) return
        const values = new FormData(event.currentTarget)
        const limits = { days: Number(values.get("days")), count: Number(values.get("count")), mb: Number(values.get("mb")) }
        const seq = ++request.current
        setBusy(true)
        setError("")
        void api.previewRetention(path, limits).then(count => {
          if (seq !== request.current) return
          setRemovals(count)
          setPending(limits)
        }).catch(err => {
          if (seq === request.current) setError(String(err))
        }).finally(() => {
          if (seq === request.current) setBusy(false)
        })
      }}>
        <h3>{t("historyLimits")}</h3>
        <p>{t("historyScope")}</p>
        {(["days", "count", "mb"] as const).map((key, i) => <label key={key}>
          {([t("retentionDays"), t("retentionCount"), t("retentionSize")])[i]}
          <input type="number" required min={1} max={[3650, 10000, 100000][i]} name={key}
            disabled={busy || !!pending} defaultValue={data.limits[key]} />
        </label>)}
        {pending ? <div>
          <p role="status">{t("historyWarning").replace("{n}", removals.toLocaleString(lang))}</p>
          <button type="button" disabled={busy} onClick={() => setPending(undefined)}>{t("historyCancel")}</button>
          <button type="button" className="tool-primary" disabled={busy} onClick={() => void load(undefined, pending)}>{t("historyConfirm")}</button>
        </div> : <button disabled={busy} className="tool-primary">{t("historyApply")}</button>}
      </form> : <>
        <div className="history-body" data-list={listOpen}>
          <aside ref={list} aria-label={title}>
            <strong>{t("historyNamed")} · {named.length}</strong>
            {named.length > 0 && <div className="history-space">{size}</div>}
            {named.slice(0,namedLimit).map(item => <label key={item.time}>
              <input type="radio" name="snapshot" checked={selected === item.time} onClick={() => { if (selected === item.time) showList(false) }} onChange={() => void choose(item.time)} />
              <span className="history-label">
                <b>{item.title}</b>
                <small>{day.format(item.time)} · {clock.format(item.time)}</small>
              </span>
            </label>)}
            {named.length > namedLimit && <button type="button" onClick={() => setNamedLimit(n => n+40)}>{t("loadMore")} · {named.length-namedLimit}</button>}
            <details key={named.length ? "grouped" : "auto"} open={!named.length || times.includes(selected ?? -1)}>
            <summary>{t("historySnapshots")} · {times.length}</summary>
            {times.slice(0,autoLimit).map((time, i) => <div key={time}>
              {(!i || day.format(time) !== day.format(times[i - 1])) && <div className="history-day">{day.format(time)}</div>}
              <label data-tip={new Date(time).toLocaleString(lang)}>
                <input type="radio" name="snapshot" checked={selected === time} onClick={() => { if (selected === time) showList(false) }} onChange={() => void choose(time)}
                  aria-label={day.format(time) + " " + clock.format(time)} />
                {clock.format(time)}
                {!i && <small>{t("historyLatest")}</small>}
              </label>
            </div>)}
            {times.length > autoLimit && <button type="button" onClick={() => setAutoLimit(n => n+40)}>{t("loadMore")} · {times.length-autoLimit}</button>}
            </details>
          </aside>
          <section aria-busy={busy}>
            <button className="history-back" ref={back} onClick={() => showList(true)}>‹ {t("historyBack")}</button>
            {version && <div className="history-info">
              <b>{version.title}</b>
              <details className="history-more" ref={menu} key={selected} onBlur={event => {
                if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false
              }}>
                <summary aria-label={t("historyMore")}>•••</summary>
                <div>
                  <button disabled={busy} onClick={() => openEditor({ kind: "edit", version })}>{t("historyEdit")}</button>
                  <button disabled={busy} onClick={() => openEditor({ kind: "delete", version })}>{t("delete")}</button>
                </div>
              </details>
              {version.description && <div>{version.description}</div>}
            </div>}
            {changes && <div className="history-modes">
              <button aria-pressed={!compare} onClick={() => setCompare(false)}>{t("historyOriginal")}</button>
              <button aria-pressed={compare} onClick={() => setCompare(true)}>{t("historyCompare")}</button>
            </div>}
            {busy ? <p role="status">{t("historyLoading")}</p>
              : error ? null : text == null ? <p>{path ? t("emptySnapshots") : t("historySaveFirst")}</p>
              : <>
                {compare && changes ? <Difference changes={changes} index={index} setIndex={setIndex} /> :
                  <pre tabIndex={0} key={selected}>{text || (t("historyEmpty"))}</pre>}
              </>}
          </section>
        </div>
        <footer>
          <span>{documents.isDirty(id) && <strong>{t("unsaved")} · </strong>}{text === current ? (t("historyIdentical")) :
            (t("historySafe"))}</span>
          <button className="tool-primary" disabled={text == null} onClick={() => {
            if (text == null) return
            dialog.current?.close()
            restoreVersion(text)
          }}>{t("historyRestore")}</button>
        </footer>
      </>}
    </dialog>, document.body)}
  </>
}

function Difference({ changes, index, setIndex }: {
  changes: ReturnType<typeof historyDiff>
  index: number
  setIndex: (value: number) => void
}) {
  const preview = useRef<HTMLPreElement>(null)
  const count = changes.filter(part => part.before !== part.after).length
  const active = Math.min(index, count - 1)
  useEffect(() => {
    const area = preview.current
    const target = area?.querySelector<HTMLElement>("[data-current]")
    if (area && target) {
      area.scrollTop += target.getBoundingClientRect().top - area.getBoundingClientRect().top - area.clientHeight / 3
    }
  }, [active, changes])
  let cursor = 0
  return <>
    <div className="history-key">
      <del>− {t("historySnapshotOnly")}</del>
      <ins>+ {t("historyCurrentOnly")}</ins>
      {count > 1 && <span>
        <button data-tip={t("historyPrevious")} aria-label={t("historyPrevious")} onClick={() => setIndex((active + count - 1) % count)}>↑</button>
        <span aria-live="polite">{active + 1} / {count}</span>
        <button data-tip={t("historyNext")} aria-label={t("historyNext")} onClick={() => setIndex((active + 1) % count)}>↓</button>
      </span>}
    </div>
    <pre tabIndex={0} ref={preview}>{changes.map(({ before, after }, i) => before === after ? before :
      <span key={i} data-current={cursor++ === active || undefined}>
        {before && <del>{before}</del>}{after && <ins>{after}</ins>}
      </span>)}</pre>
  </>
}
