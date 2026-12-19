import { Select } from "./Select"
import { useRef, useState } from "react"
import { api } from "../api"
import { compareDraft } from "../ai/diff"
import { documents } from "../docs"
import { currentLang } from "../i18n"
import { useWorkspace } from "../store"
import { restoreVersion } from "../workspace"
import { createPortal } from "react-dom"

export function History({ path }: { path: string }) {
  const zh = currentLang().startsWith("zh")
  const title = zh ? "版本历史" : "Version history"
  const dialog = useRef<HTMLDialogElement>(null)
  const request = useRef(0)
  const [data, setData] = useState<Awaited<ReturnType<typeof api.history>>>()
  const [error, setError] = useState("")
  const [selected, select] = useState<number>()
  const original = documents.get(useWorkspace.getState().activeId)?.text ?? ""
  async function load(time?: number, settings?: NonNullable<typeof data>["limits"]) {
    const seq = ++request.current
    setError("")
    select(time)
    setData(prev => prev && { ...prev, text: null })
    try {
      const result = await api.history(path, time, settings)
      if (seq === request.current) setData(result)
    } catch (err) {
      if (seq === request.current) setError(String(err))
    }
  }
  return <>
    <button className="status-chip" onClick={() => { dialog.current?.showModal(); void load() }}>{title}</button>
    {createPortal(<dialog className="version-history" ref={dialog} aria-label={title} onClose={() => {
      request.current++
      select(undefined)
      setData(undefined)
      setError("")
    }}>
      <header><strong>{title}</strong><button onClick={() => dialog.current?.close()} aria-label={zh ? "关闭" : "Close"}>×</button></header>
      <p>{path}</p>
      {error && <p role="alert">{error}</p>}
      {data && <>
        <form onSubmit={e => {
          e.preventDefault()
          const values = new FormData(e.currentTarget)
          if (window.confirm(zh ? "应用限制并清理超限版本？" : "Apply limits and prune older versions?"))
            void load(undefined, {days: Number(values.get("days")), count: Number(values.get("count")), mb: Number(values.get("mb"))})
        }}>
          {(["days", "count", "mb"] as const).map((key,i) => <label key={key}>
            {(zh ? ["天数","每篇版本数","总容量 MB"] : ["Days","Versions per file","Total MB"])[i]}
            <input type="number" required min={1} max={[3650,10000,100000][i]} name={key} defaultValue={data.limits[key]} />
          </label>)}
          <button>{zh ? "应用限制" : "Apply limits"}</button>
        </form>
        {data.times.length ? <Select aria-label={title} value={selected ?? ""} onChange={e => void load(Number(e.target.value))}>
          <option disabled value="">{zh ? "选择版本对比" : "Compare version"}</option>
          {data.times.map(time => <option key={time} value={time}>{new Date(time).toLocaleString()}</option>)}
        </Select> : <p>{zh ? "暂无历史快照" : "No snapshots yet"}</p>}
        {selected && data.text != null && !error && <>
          <pre>{compareDraft(original,data.text).map(({before,after},i) => before === after ? before : <span key={i}><del>{before}</del><ins>{after}</ins></span>)}</pre>
          <button onClick={() => {dialog.current?.close(); restoreVersion(data.text!)}}>{zh ? "恢复到独立草稿" : "Restore as new draft"}</button>
        </>}
      </>}
    </dialog>, document.body)}
  </>
}
