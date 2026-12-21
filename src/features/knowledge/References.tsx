import { IconClose } from "../../shared/ui/icons"
import { useEffect, useRef, useState } from "react"
import { api } from "../../shared/api"
import { excerpts, referenceText, type Reference } from "../ai/references"
import { CONTEXT_CHAR_LIMIT } from "../ai/types"
import { t } from "../../shared/i18n"
import { collectMarkdownFiles, liveNote } from "./knowledge"
import { useWorkspace } from "../workspace/store"

export type Attachment = Reference & { original: string; edited?: boolean }

function balance(files: Attachment[]) {
  const reserved = referenceText(files.map(f => ({name:f.name, text:f.edited ? f.text : ""}))).length
  const allocated = excerpts(files.filter(f => !f.edited).map(f => ({name:f.name, text:f.original})), CONTEXT_CHAR_LIMIT - reserved)
  let index = 0
  return files.map(f => f.edited ? f : {...f, text:allocated[index++].text})
}

type Props = {
  searchRequest: number
  items: Attachment[]
  change: (items: Attachment[]) => void
  pending: boolean
  setPending: (pending: boolean) => void
  focusComposer: () => void
  cancel: () => void
}

export function References({searchRequest,items,change,pending,setPending,focusComposer,cancel}: Props) {
  const root = useWorkspace(s=>s.root)
  const [files,setFiles] = useState<string[]>([])
  const [query,setQuery] = useState("")
  const [cursor,setCursor] = useState(0)
  const [error,setError] = useState("")
  const [panel,setPanel] = useState<"search" | "review" | null>("search")
  const container = useRef<HTMLDivElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const alive = useRef(false)
  useEffect(() => { setPanel("search"); setQuery(""); setCursor(0) }, [searchRequest])
  const size = referenceText(items).length
  const needle = query.trim().toLowerCase()
  const matches = files.filter(name=>name.toLowerCase().includes(needle))
  const truncated = items.some(f=>!f.edited && f.text.length < f.original.length)

  useEffect(() => {
    alive.current = true
    let stale = false
    if (root) void collectMarkdownFiles(root).then(list => {
      if (!stale) setFiles(list.map(f=>f.path.slice(root.replace(/[\\/]+$/, "").length + 1)))
    }).catch(err=>{if (!stale) setError(String(err))})
    return () => { stale=true; alive.current=false }
  },[root])
  useEffect(() => {
    if (panel === "search") search.current?.focus()
  }, [panel])
  useEffect(() => {
    function outside(event: PointerEvent) {
      if (!container.current?.contains(event.target as Node)) {
        setPanel(null)
        if (!items.length && !pending) cancel()
      }
    }
    document.addEventListener("pointerdown",outside)
    return () => document.removeEventListener("pointerdown",outside)
  },[panel, items.length, pending, cancel])
  useEffect(() => {
    container.current?.querySelector(".ref-result.active")?.scrollIntoView?.({block:"nearest"})
  },[cursor,query])

  function finish() { setPanel(null); focusComposer() }
  function remove(name: string) {
    const remaining = items.filter(item => item.name !== name)
    if (!remaining.length) {
      cancel()
      focusComposer()
      return
    }
    change(balance(remaining))
  }
  async function toggle(name:string) {
    if (!root || pending || !name) return
    if (items.some(f=>f.name===name)) return remove(name)
    setError("")
    setPending(true)
    try {
      const path = root.replace(/[\\/]+$/,"") + (root.includes("\\") ? "\\" : "/") + name
      const text = liveNote(path)?.text ?? (await api.readNote(path)).text
      if (!alive.current) return
      if (!text.trim()) { setError(t("refEmpty")); return }
      change(balance([...items,{name,text,original:text}]))
      setQuery("")
      setCursor(0)
    } catch(err) { if (alive.current) setError(String(err)) }
    finally { if (alive.current) setPending(false) }
  }

  return <div className="ref-inline" ref={container} onKeyDown={e=>{
    if (e.nativeEvent.isComposing || e.keyCode === 229) return
    if (e.key==="Escape") { e.preventDefault(); e.stopPropagation(); if (!items.length) cancel(); finish() }
  }}>
    {panel && <div className="ref-popover">
      {panel==="search" ? <>
        <input ref={search} type="search" aria-label={t("aiReferences")} value={query}
          placeholder={t("refSearch")}
          onChange={e=>{setQuery(e.target.value);setCursor(0)}}
          onKeyDown={e=>{
            if (e.nativeEvent.isComposing || e.keyCode===229) return
            if (e.key==="Enter") {e.preventDefault();void toggle(matches[cursor])}
            if (e.key==="Tab" && !e.shiftKey && items.length) {e.preventDefault();finish()}
            if (e.key==="ArrowDown" || e.key==="ArrowUp") {
              e.preventDefault()
              setCursor(i=>Math.max(0, Math.min(matches.length-1,i+(e.key==="ArrowDown"?1:-1))))
            }
          }}/>
        <div className="ref-results">
          {!root ? <p>{t("refWorkspace")}</p>
            : !matches.length && <p>{t("refNone")}</p>}
          {matches.map((name,i)=>{
            const checked = items.some(f=>f.name===name)
            return <button type="button" className={"ref-result"+(cursor===i?" active":"")} key={name}
              aria-pressed={checked} disabled={pending} data-tip={name}
              onMouseDown={e=>e.preventDefault()} onClick={()=>void toggle(name)}>
              <span>{name}</span><b aria-hidden="true">{checked?"✓":"+"}</b>
            </button>
          })}
        </div>
      </> : <div className="ref-results">
        {items.map((item,i)=><label key={item.name}>{item.name} · {item.text.length}/{item.original.length}
          <textarea aria-label={item.name} value={item.text} onChange={e=>change(items.map((f,n)=>n===i?{...f,text:e.target.value,edited:true}:f))}/>
        </label>)}
      </div>}
      {error && <p role="alert" data-tip={error}>{error === t("refEmpty") ? error : t("refFailed")}</p>}
      <footer><span>{t("refCount").replace("{n}", String(items.length))} · {size.toLocaleString()} / {CONTEXT_CHAR_LIMIT.toLocaleString()}</span>
        <button type="button" disabled={!items.length || pending} onClick={finish}>{t("refPrompt")}<kbd aria-hidden="true">⇥</kbd></button>
      </footer>
    </div>}
    <div className="ref-actions">
      <button type="button" className="ref-add" aria-expanded={panel==="search"}
        onClick={() => {
          if (panel !== "search") return setPanel("search")
          if (!items.length && !pending) cancel()
          finish()
        }}>
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16">
          <path d="M3 8h10M8 3v10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
        {t("aiReferences")}
      </button>
      <button type="button" className="ref-cancel" onClick={()=>{cancel();focusComposer()}}>{t("refCancel")}</button>
    </div>
    {items.length > 0 && <div className="ref-tags">
      {items.map(item=><button type="button" key={item.name} disabled={pending} className="ref-chip"
        data-tip={item.name} aria-label={t("refRemove").replace("{name}", () => item.name)} onClick={()=>remove(item.name)}>
        <span>{item.name}</span> <IconClose width={13} height={13} /></button>)}
    </div>}
    {items.length>0 && <button type="button" className="ref-review" disabled={pending}
      onClick={()=>setPanel(panel==="review"?null:"review")}>
      {t("refReview")}{truncated ? t("refTrimmed"):""}
      {size>CONTEXT_CHAR_LIMIT && " · "+size+" / 12,000"}
    </button>}
  </div>
}
