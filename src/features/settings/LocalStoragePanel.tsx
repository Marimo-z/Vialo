import { useEffect, useState } from "react"
import { api, type StorageReport, type StoredVersion } from "../../shared/api"
import { t } from "../../shared/i18n"
import { baseName, pathStartsWith, samePath } from "../../shared/lib/paths"
import { useWorkspace } from "../workspace/store"
import { explain, restoreVersion, relocateWorkspace } from "../workspace/workspace"
import { retargetFavorites, updateFavorites, useFavorites } from "../workspace/favorites"
import { SettingsActionRow } from "./SettingsFields"

function size(bytes: number) {
  return bytes < 1024 ? bytes + " B" : bytes < 1048576 ? (bytes / 1024).toFixed(1) + " KB" : (bytes / 1048576).toFixed(1) + " MB"
}

export function LocalStoragePanel() {
  const [open, setOpen] = useState(false)
  return <>
    <SettingsActionRow label={t("storageTitle")}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? t("close") : t("storageManage")}</button>
    </SettingsActionRow>
    {open && <StorageDetails />}
  </>
}

function StorageDetails() {
  const root = useWorkspace(s => s.root)
  const favorites = useFavorites(root)
  const spaces = useWorkspace(s => s.spaces)
  const parked = spaces.filter(s => !root || !samePath(s.root,root))
    .flatMap(s => s.tabs.filter(tab => tab.draft).map(tab => ({...tab, root:s.root})))
  const [report,setReport] = useState<StorageReport>()
  const [offline,setOffline] = useState<string[]>([])
  const [limit,setLimit] = useState(40)
  const [filter,setFilter] = useState("")
  const [selected,setSelected] = useState<number[]>([])
  const [lost,setLost] = useState<string[]>([])
  const [preview,setPreview] = useState<{ path?:string; text:string }>()
  const [busy,setBusy] = useState(false)
  const [message,setMessage] = useState("")
  const [confirm,setConfirm] = useState<() => void>()
  const [summary,setSummary] = useState("")
  const versions = report?.versions ?? []
  const clean = versions.filter(v => !v.named && selected.includes(v.time))
  const total = (items:StoredVersion[]) => size(items.reduce((n,item) => n + item.size,0))
  const legacy = root && !offline.includes(root) ? favorites.missing : []
  function run(task:()=>Promise<void>) {
    setBusy(true)
    setMessage("")
    void task().catch(e => setMessage(explain(e))).finally(() => setBusy(false))
  }
  async function refresh(clean?: StoredVersion[]) {
    const result = await api.storageReport(clean)
    setReport(result)
    setLimit(40)
    setSelected([])
    setLost([])
    setPreview(undefined)
    setOffline(await api.offlineSpaces())
    if (root) await updateFavorites(root)
    if (clean) setMessage(t("storageResult")+" · "+[result.removed,result.skipped,result.failed].join(" / "))
  }
  useEffect(() => { run(() => refresh()) },[root])
  function ask(text:string, task:()=>Promise<void>) {
    setSummary(text)
    setConfirm(() => () => { setConfirm(undefined); run(task) })
  }
  async function locate(path:string, folder:boolean) {
    const next = folder ? await api.pickFolder(t("locateSpace")) : (await api.pickMarkdownFile(t("missingLink"),root))?.path
    if (!next || samePath(path,next)) return
    ask(path + "\n→ " + next, async () => {
      if (folder) {
        await relocateWorkspace(path,next)
      } else {
        if (await api.linkHistory(path,next)) await api.retryHistory()
        if (root && legacy.includes(path)) await retargetFavorites(root,path,next)
      }
      await refresh()
    })
  }
  const query = filter.toLowerCase()
  const matches = versions.filter(v => (v.path + " " + (v.named?.title ?? "")).toLowerCase().includes(query))
  return <div className="storage-details">
    <div>{t("storageTypes")}</div>
    <strong>{report ? [total(versions.filter(v=>!v.named)),total(versions.filter(v=>v.named)),size(report.drafts)].join(" / ") : "…"}</strong>
    {message && <div role="status">{message}</div>}
    {confirm ? <div>
      <pre>{summary}</pre>
      <button onClick={() => setConfirm(undefined)}>{t("cancel")}</button>
      <button onClick={confirm}>{t("confirm")}</button>
    </div> : <fieldset disabled={busy}>
      <div className="space-row"><input type="search" placeholder={t("search")} aria-label={t("search")} value={filter} onChange={e=>{ setFilter(e.target.value); setLimit(40); setSelected([]) }} />
        <button onClick={() => run(()=>refresh())}>{t("refresh")}</button></div>
      {parked.length > 0 && <details>
        <summary>{t("historyRestore")} · {parked.length}</summary>
        {parked.map(tab => <div className="stored-item" key={tab.id}>
          <button data-tip={tab.path ?? tab.root} onClick={() => run(async () => {
            const [draft] = await api.recoverDrafts([tab.id])
            if (!draft) throw Error(t("recoveryFailed"))
            setPreview({path:tab.path ?? draft.sourcePath ?? undefined,text:draft.text})
          })}>{baseName(tab.root)} / {tab.path ? baseName(tab.path) : t("untitled")}</button>
        </div>)}
      </details>}
      <div className="stored-list">
        {matches.slice(0,limit).map(v => <div className="stored-item" key={v.time}>
          <input type="checkbox" disabled={!!v.named} aria-label={v.path} checked={selected.includes(v.time)}
            onChange={e => setSelected(e.target.checked ? [...selected,v.time] : selected.filter(time=>time!==v.time))}/>
          <button data-tip={v.path} onClick={()=>run(async()=>setPreview({path:v.path,text:await api.storedText(v.time)}))}>
            {baseName(v.path)} · {v.named?.title ?? t("historySnapshots")} · {size(v.size)}
            <small>{new Date(v.time).toLocaleString()} {v.archived ? " · " + t("delete") + " " + new Date(v.archived).toLocaleString() : ""}</small>
          </button>
        </div>)}
        {matches.length > limit && <button type="button" onClick={()=>setLimit(n=>n+40)}>{t("loadMore")} · {matches.length-limit}</button>}
        {report && !matches.length && t("emptySnapshots")}
      </div>
      {preview && <><p>{preview.path}</p><pre>{preview.text}</pre><button onClick={() => {
        useWorkspace.getState().setSettingsOpen(false)
        restoreVersion(preview.text,preview.path)
      }}>{t("historyRestore")}</button></>}
      {!!clean.length && <button onClick={()=>ask(t("storageClean")+" · "+total(clean)+"\n"+clean.map(v=>v.path+" · "+new Date(v.time).toLocaleString()).join("\n"),()=>refresh(clean))}>
        {t("storageClean")} · {total(clean)}</button>}
      {report && (offline.length + legacy.length + report.missing.length > 0) && <div>
        <strong>{t("storageLost")}</strong>
        {[...new Set([...offline,...legacy,...report.missing.filter(path => !offline.some(dir => pathStartsWith(path,dir)))])].map(path=><div key={path} className="stored-item">
          {(offline.includes(path)||legacy.includes(path)) && <input type="checkbox" aria-label={path} checked={lost.includes(path)}
            onChange={e => setLost(e.target.checked ? [...lost,path] : lost.filter(p=>p!==path))} />}
          <button data-tip={path} onClick={()=>run(()=>locate(path,offline.includes(path)))}>{path} · {offline.includes(path)?t("locateSpace"):t("missingLink")}</button>
        </div>)}
        {!!lost.length && <button onClick={()=>ask(t("removeRecords")+"\n"+lost.join("\n"),async()=>{
          await api.offlineSpaces(lost.filter(p=>offline.includes(p)))
          useWorkspace.setState({spaces:await api.spaces()})
          if (root && !offline.includes(root)) {
            const {missing}=await api.workspaceFavorites(root)
            await updateFavorites(root,paths=>paths.filter(p=>!lost.includes(p)||!missing.includes(p)))
          }
          await refresh()
        })}>{t("removeRecords")}</button>}
      </div>}
    </fieldset>}
  </div>
}
