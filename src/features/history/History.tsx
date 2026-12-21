import { CloseButton } from "../../shared/ui/CloseButton"
import { useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { api } from "../../shared/api"
import { compareDraft } from "../ai/diff"
import { TipButton } from "../../shared/ui/Tip"
import { htmlLang, t } from "../../shared/i18n"
import { restoreVersion } from "../workspace/workspace"
import "./history.css"

type Snapshot = Awaited<ReturnType<typeof api.history>>

export function History({ path, current }: { path: string; current: string }) {
  const lang = htmlLang()
  const title = t("historyTitle")
  const dialog = useRef<HTMLDialogElement>(null)
  const request = useRef(0)
  const [data, setData] = useState<Snapshot>()
  const [selected, select] = useState<number>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [compare, setCompare] = useState(false)
  const [settings, setSettings] = useState(false)
  const [pending, setPending] = useState<Snapshot["limits"]>()
  const [removals, setRemovals] = useState(0)
  const day = useMemo(() => new Intl.DateTimeFormat(lang, { dateStyle: "medium" }), [lang])
  const clock = useMemo(() => new Intl.DateTimeFormat(lang, { timeStyle: "medium", hour12: false }), [lang])

  async function load(time?: number, limits?: Snapshot["limits"]) {
    const seq = ++request.current
    setBusy(true)
    setError("")
    select(time)
    try {
      let result = await api.history(path, time, limits)
      if (seq !== request.current) return
      setSettings(false)
      setPending(undefined)
      if (time === undefined && result.times.length) {
        setData(result)
        const latest = result.times[0]
        select(latest)
        result = await api.history(path, latest)
      }
      if (seq === request.current) setData(result)
    } catch (err) {
      if (seq === request.current) setError(String(err))
    } finally {
      if (seq === request.current) setBusy(false)
    }
  }

  const text = busy || error || settings ? null : data?.text
  const changes = useMemo(() => compare && text != null && current !== text
    ? compareDraft(current, text) : null, [compare, current, text])
  const times = data?.times ?? []

  return <>
    <TipButton className="status-chip history-trigger" tip={title} aria-haspopup="dialog"
      onClick={() => { dialog.current?.showModal(); void load() }}>
      <svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 4v4h4M3.3 8a7 7 0 1 1 .6 5.5M10 6v4l3 2"/>
      </svg>
      <span>{title}</span>
    </TipButton>
    {createPortal(<dialog className="version-history" ref={dialog} aria-label={title} onCancel={event => {
      if (!settings) return
      event.preventDefault()
      if (busy) return
      if (pending) setPending(undefined)
      else setSettings(false)
    }} onClose={() => {
      request.current++
      setData(undefined)
      select(undefined)
      setPending(undefined)
      setSettings(false)
      setCompare(false)
      setBusy(false)
      setError("")
    }}>
      <header>
        <strong>{title}</strong>
        <span data-tip={path}>{path.split(/[\\/]/).pop()}</span>
        <button disabled={!data || busy} aria-expanded={settings} onClick={() => {
          setSettings(!settings)
          setPending(undefined)
        }}>{settings ? (t("historyBack")) : (t("historyRetention"))}</button>
        <CloseButton className="history-close" onClick={() => dialog.current?.close()} />
      </header>
      {error && <div role="alert" data-tip={error}>
        {error.includes("expired") ? (t("historyExpired")) : t("historyFailed")}
        <button onClick={() => void load()}>{t("historyReload")}</button>
      </div>}
      {settings && data ? <form onSubmit={event => {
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
        <div className="history-body">
          <aside aria-label={title}>
            <strong>{t("historySnapshots")} · {times.length}</strong>
            {times.map((time, i) => <div key={time}>
              {(!i || day.format(time) !== day.format(times[i - 1])) && <div className="history-day">{day.format(time)}</div>}
              <label data-tip={new Date(time).toLocaleString(lang)}>
                <input type="radio" name="snapshot" checked={selected === time} onChange={() => void load(time)}
                  aria-label={day.format(time) + " " + clock.format(time)} />
                {clock.format(time)}
                {!i && <small>{t("historyLatest")}</small>}
              </label>
            </div>)}
          </aside>
          <section aria-busy={busy}>
            {times.length > 0 && <div className="history-modes">
              <button aria-pressed={!compare} onClick={() => setCompare(false)}>{t("historyOriginal")}</button>
              <button disabled={text != null && text === current && !compare} aria-pressed={compare} onClick={() => setCompare(true)}>{t("historyCompare")}</button>
            </div>}
            {busy ? <p role="status">{t("historyLoading")}</p>
              : error ? null : text == null ? <p>{t("emptySnapshots")}</p>
              : <>
                {changes ? <Difference changes={changes} /> :
                  <pre tabIndex={0} key={selected}>{text || (t("historyEmpty"))}</pre>}
              </>}
          </section>
        </div>
        <footer>
          <span>{text === current ? (t("historyIdentical")) :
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

function Difference({ changes }: { changes: ReturnType<typeof compareDraft> }) {
  const preview = useRef<HTMLPreElement>(null)
  const [index, setIndex] = useState(0)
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
      <del>{t("historyCurrentOnly")}</del>
      <ins>{t("historySnapshotOnly")}</ins>
      {count > 1 && <span>
        <button aria-label={t("historyPrevious")} onClick={() => setIndex((active + count - 1) % count)}>↑</button>
        <span aria-live="polite">{active + 1} / {count}</span>
        <button aria-label={t("historyNext")} onClick={() => setIndex((active + 1) % count)}>↓</button>
      </span>}
    </div>
    <pre tabIndex={0} ref={preview}>{changes.map(({ before, after }, i) => before === after ? before :
      <span key={i} data-current={cursor++ === active || undefined}>
        {before && <del>{before}</del>}{after && <ins>{after}</ins>}
      </span>)}</pre>
  </>
}
