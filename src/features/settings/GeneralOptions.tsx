import { useEffect, useRef, useState, type ReactNode } from "react"
import { getVersion } from "@tauri-apps/api/app"
import { invoke } from "@tauri-apps/api/core"
import { t, type Key } from "../../shared/i18n"
import { portable } from "../../shared/portable"
import { api } from "../../shared/api"
import { LINKS } from "../workspace/links"
import { useWorkspace } from "../workspace/store"
import { checkForUpdates } from "../../app/update"
import { allowed, binding, commands, GROUPS, saveBindings, stroke, useBindings, type Bindings } from "../../app/keybindings"
import { changeGeneral, defaults, useGeneral } from "./general"
import { backup, prepareImport } from "./backup"
import { SelectRow, SettingsActionRow, ToggleRow } from "./SettingsFields"
import "./general.css"

function Transfer({keysOnly = false}: {keysOnly?:boolean}) {
  const [apply,setApply] = useState<(()=>void)|null>(null)
  const [notice,notify] = useState("")
  async function transfer(write:boolean) {
    try {
      notify("")
      setApply(null)
      const result = await invoke<string|null>("language_dialog",{
        title:t(write?"keyExport":"keyImport"), kind:keysOnly?"bindings":"settings",
        template:write?JSON.stringify(backup(keysOnly),null,2):null,
      })
      if (result == null) return
      if (write) notify(t("configDone"))
      else {
        const next = prepareImport(result,keysOnly)
        setApply(()=>next)
      }
    } catch { notify(t("keyFailure")) }
  }
  return <div className="pref-transfer">
    <div className="settings-actions">
      {apply ? <><span>{t("keyConfirm")}</span>
        <button onClick={()=>setApply(null)}>{t("cancel")}</button>
        <button onClick={()=>{
          try { apply(); notify(t("configDone")) } catch { notify(t("keyFailure")) }
          setApply(null)
        }}>{t("confirm")}</button></> :
        <><button onClick={()=>void transfer(false)}>{t("keyImport")}</button>
        <button onClick={()=>void transfer(true)}>{t("keyExport")}</button></>}
    </div>
    {notice && <small role="status">{notice}</small>}
  </div>
}

export function KeySettings() {
  const map = useBindings(s=>s.map)
  const [query,search] = useState("")
  const [filter,choose] = useState("keyAll")
  const [editing,edit] = useState<Key|null>(null)
  const [pending,propose] = useState<string|null>(null)
  const [error,report] = useState("")
  const [reset,confirmReset] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const conflict = pending && commands.find(c=>c.label!==editing && binding(c,map)===pending)
  function stop() { edit(null);propose(null);report("");confirmReset(false) }
  function save(next:Bindings) {
    try { saveBindings(next);stop() } catch { report(t("keyFailure")) }
  }
  function assign(id:Key,key:string,replace=false) {
    const next = {...map}
    const other = key && commands.find(c=>c.label!==id && binding(c,map)===key)
    if (other && !replace) { edit(id);propose(key);return }
    if (other) {
      if (binding(other,{})) next[other.label]=""
      else delete next[other.label]
    }
    if (key===binding(commands.find(c=>c.label===id)!,{})) delete next[id]
    else next[id]=key
    save(next)
  }
  useEffect(()=>{
    if (!editing) return
    input.current?.focus()
    const record = (e:KeyboardEvent) => {
      if (e.isComposing || e.keyCode===229) return
      if (e.key==="Escape") { e.preventDefault();e.stopImmediatePropagation();stop();return }
      if (e.target !== input.current || e.key==="Tab") return
      e.preventDefault()
      e.stopImmediatePropagation()
      if (e.repeat || ["Control","Alt","Shift","Meta"].includes(e.key)) return
      const key = stroke(e)
      propose(null)
      if (!key || !allowed(key)) { report(t("keyInvalid"));return }
      report("")
      assign(editing,key)
    }
    window.addEventListener("keydown",record,true)
    return ()=>window.removeEventListener("keydown",record,true)
  },[editing,map])
  const term = query.toLowerCase().replaceAll(" ","")
  const visible = commands.filter(c=>{
    const key=binding(c,map)
    return (filter==="keyAll" || (filter==="keyChanged"? map[c.label]!==undefined : !key)) &&
      (t(c.label)+" "+key+" "+binding(c,{})).toLowerCase().replaceAll(" ","").includes(term)
  })
  return <div className="key-settings">
    <div className="key-top"><h3>{t("keySettings")}</h3><Transfer keysOnly /></div>
    <input type="search" aria-label={t("keySearch")} placeholder={t("keySearch")} value={query} onChange={e=>{stop();search(e.target.value)}}/>
    <div className="key-top">
      <div className="settings-choices">{(["keyAll","keyChanged","keyNone"] as const).map(k=>
        <button key={k} aria-pressed={filter===k} className={filter===k?"is-on":""} onClick={()=>{stop();choose(k)}}>{t(k)}</button>)}</div>
      <div className="settings-actions">{reset ? <><button onClick={stop}>{t("cancel")}</button>
        <button onClick={()=>save({})}>{t("confirm")}</button></> :
        <button disabled={!Object.keys(map).length} onClick={()=>{stop();confirmReset(true)}}>{t("keyReset")}</button>}</div>
    </div>
    <small>{reset?t("keyConfirm"):t("keyHint")}</small>
    {!editing && error && <small role="alert">{error}</small>}
    {!visible.length && <p>{t("settingsNoMatches")}</p>}
    {GROUPS.map(group=>{
      const rows=group.rows.filter(c=>visible.includes(c))
      return rows.length>0 && <div className="settings-group" key={group.title}>
        <h4>{t(group.title)}</h4>
        {rows.map(row=>{
          const id=row.label, key=binding(row,map)
          return <div className="key-line" key={id}>
            <div className="key-top">
              <span className="settings-label">{t(id)}</span>
              <div className="settings-actions">
                {map[id]!==undefined && <button onClick={()=>assign(id,binding(row,{}))}>{t("pdfReset")}</button>}
                {editing===id ? <input ref={input} readOnly value={pending??""} placeholder={t("keyPress")} aria-label={t("keyPress")} /> :
                  <button aria-label={t(id)+" · "+(key||t("keyNone"))} className="key-bind" onClick={()=>{stop();edit(id)}}>{key||t("keyNone")}</button>}
                {editing===id && <button onClick={stop}>{t("cancel")}</button>}
                {key && <button title={t("keyClear")} aria-label={t("keyClear")+" "+t(id)} onClick={()=>assign(id,"")}>×</button>}
              </div>
            </div>
            {editing===id && conflict && <div className="key-collision" role="alert">
              {t("keyTaken")}「{t(conflict.label)}」
              <button onClick={()=>assign(id,pending!,true)}>{t("keyReplace")}</button>
            </div>}
            {editing===id && error && <small role="alert">{error}</small>}
          </div>
        })}
      </div>
    })}
  </div>
}

export function GeneralOptions({children}:{children:ReactNode}) {
  const g=useGeneral()
  const [reset,confirmReset]=useState(false)
  const recent=useWorkspace(s=>s.recentRoots)
  const [version,setVersion]=useState("")
  const [login,setLogin]=useState<boolean|null>(null)
  const [error,setError]=useState("")
  const windows=/Win/.test(navigator.platform)
  useEffect(()=>{
    if (!("__TAURI_INTERNALS__" in window)) return
    void getVersion().then(setVersion).catch(()=>{})
    if (windows && !portable) void invoke<boolean>("login_start").then(setLogin).catch(()=>{})
  },[windows])
  const toggle=(id: keyof typeof g,label:Key)=><ToggleRow label={t(label)} checked={Boolean(g[id])}
    onChange={value=>changeGeneral({[id]:value})}/>
  const folders=recent.filter(Boolean)
  const startupMode=g.startup==="folder" && !folders.includes(g.folder) ? "resume" : g.startup
  return <>
    <div className="settings-group pref-options">
      <h3>{t("startSession")}</h3>
      <SelectRow label={t("startMode")} value={startupMode} options={[
        {id:"resume",label:t("startLast")},{id:"blank",label:t("startNew")},
        ...(folders.length?[{id:"folder",label:t("startFolder")}]:[])]}
        onChange={startup=>changeGeneral({startup,folder:folders.includes(g.folder)?g.folder:folders[0]||""})}/>
      {startupMode==="folder" && <SelectRow label={t("startPath")} value={g.folder} options={folders.map(id=>({id,label:id}))} onChange={folder=>changeGeneral({folder})}/>}
      <SelectRow label={t("lastAction")} value={Number(g.lastNew)} options={[{id:0,label:t("lastEmpty")},{id:1,label:t("startNew")}]}
        onChange={value=>changeGeneral({lastNew:!!value})}/>
      {toggle("rememberCursor","cursorRestore")}
      {toggle("restorePanes","paneRestore")}
    </div>
    <div className="settings-group pref-options">
      <h3>{t("systemGroup")}</h3>
      {windows && toggle("windowBounds","windowRestore")}
      {windows && toggle("tray","trayClose")}
      {login!==null && <ToggleRow label={t("startLogin")} checked={login} onChange={enabled=>{
        void invoke<boolean>("login_start",{enabled}).then(setLogin).catch(()=>setError(t("commandFailed")))
      }}/>}
      {windows && <SettingsActionRow label={t("defaultApp")}><button onClick={()=>void invoke("open_default_apps").catch(()=>setError(t("commandFailed")))}>{t("openDefaults")}</button></SettingsActionRow>}
      {error && <small role="alert">{error}</small>}
    </div>
    <div className="settings-group pref-options">
      <h3>{t("feedbackGroup")}</h3>
      {toggle("wheelZoom","wheelZoom")}
      <SelectRow label={t("wheelSpeed")} value={g.speed} options={[50,75,100,125,150,200].map(id=>({id,label:id+"%"}))} onChange={speed=>changeGeneral({speed})}/>
      {toggle("saveFeedback","saveFeedback")}
      {toggle("exportFeedback","exportFeedback")}
      {toggle("reduceMotion","lessMotion")}
    </div>
    <div className="settings-group pref-options">
      <h3>{t("updateGroup")}</h3>{children}
      <SettingsActionRow label={"Vialo "+version}>
        <button onClick={()=>void api.openExternal(LINKS.changelog)}>{t("changelog")}</button>
        <button onClick={()=>{useWorkspace.getState().setSettingsOpen(false);void checkForUpdates()}}>{t("checkForUpdates")}</button>
      </SettingsActionRow>
    </div>
    <div className="settings-group pref-options"><h3>{t("configGroup")}</h3>
      <small>{t("configHint")}</small>
      <div className="pref-config-actions">
        <Transfer />
        <div className="settings-actions">
          {reset ? <>
            <span>{t("keyConfirm")}</span>
            <button onClick={()=>confirmReset(false)}>{t("cancel")}</button>
            <button onClick={()=>{
              try { changeGeneral(defaults); confirmReset(false) }
              catch { setError(t("keyFailure")) }
            }}>{t("confirm")}</button>
          </> : <button onClick={()=>confirmReset(true)}>{t("resetGeneralOptions")}</button>}
        </div>
      </div>
    </div>
  </>
}
