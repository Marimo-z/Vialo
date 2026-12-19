import { Select } from "./Select"
import { useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { api } from "../api"
import { editorSnapshot, type AiSnapshot } from "../ai/apply"
import { excerpts, referenceText, type Reference } from "../ai/references"
import { useAiSession } from "../ai/session"
import { CONTEXT_CHAR_LIMIT } from "../ai/types"
import { currentLang } from "../i18n"
import { collectMarkdownFiles, liveNote } from "../knowledge"
import { useWorkspace } from "../store"

export function References({onClose}: {onClose: () => void}) {
  const zh = currentLang().startsWith("zh")
  const root = useWorkspace(s=>s.root)
  const busy = useAiSession(s=>s.busy)
  const modal = useRef<HTMLDialogElement>(null)
  const source = useRef<AiSnapshot | undefined>(undefined)
  const [query,setQuery] = useState("")
  const [files,setFiles] = useState<string[]>([])
  const [originals,setOriginals] = useState<Reference[]>([])
  const [items,setItems] = useState<Reference[]>([])
  const [prompt,setPrompt] = useState("")
  const [error,setError] = useState("")
  const [pending,setPending] = useState(false)
  const body = referenceText(items)
  const label = zh ? "引用文档" : "Reference notes"

  useEffect(() => {
    let cancelled = false
    source.current = editorSnapshot()
    setPrompt(useAiSession.getState().input)
    modal.current?.showModal()
    if (root) {
      setPending(true)
      void collectMarkdownFiles(root).then(list => {
        if (!cancelled) setFiles(list.map(file => file.path))
      }).catch(err=>setError(String(err))).finally(()=>{if (!cancelled) setPending(false)})
    }
    return () => { cancelled=true }
  },[root])
  function rebalance(next:Reference[]) {
    const fixed = next.map(file => items.find(item=>item.name===file.name && edited.current.has(item.name)))
    const reserved = referenceText(next.map((file,i)=>({...file,text:fixed[i]?.text ?? ""}))).length
    const remaining = excerpts(next.filter((_,i)=>!fixed[i]), CONTEXT_CHAR_LIMIT-reserved)
    setOriginals(next)
    setItems(next.map((_,i)=>fixed[i] ?? remaining.shift()!))
  }
  const edited = useRef(new Set<string>())
  async function add(path:string) {
    if (!path || !root) return
    setPending(true); setError("")
    try {
      const text = liveNote(path)?.text ?? (await api.readNote(path)).text
      if (!modal.current?.open) return
      const next = [...originals,{name:path.slice(root.length+1),text}]
      rebalance(next)
      setQuery("")
    } catch(err) { setError(String(err)) }
    finally { setPending(false) }
  }
  function send() {
    const current = editorSnapshot()
    if (source.current?.source?.id !== current.source?.id || source.current?.document !== current.document) {
      setError(zh ? "当前文稿已变化，请重新打开引用。" : "Document changed. Reopen references.")
      return
    }
    modal.current?.close()
    void useAiSession.getState().send({...current, prompt, reviewedReferences:body})
  }
  const matches = root ? files.filter(path=>path.slice(root.length+1).toLowerCase().includes(query.trim().toLowerCase()) &&
    !originals.some(f=>f.name===path.slice(root.length+1))) : []
  return createPortal(<dialog ref={modal} className="version-history references" aria-label={label} onClose={onClose}>
    <header><strong>{label} · {items.length}</strong><button onClick={()=>modal.current?.close()}>{zh ? "取消" : "Cancel"}</button></header>
    <p>{zh ? "仅发送下方节选和指令。可直接编辑节选，已修改的内容会保留。" : "Only reviewed excerpts and your instruction are included. Edited excerpts are preserved."}</p>
    {root ? <div className="reference-picker">
      <input type="search" autoFocus value={query} aria-label={zh ? "搜索文档" : "Search notes"} placeholder={zh ? "搜索文件名或路径" : "Search name or path"}
        onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{
          if(e.key==="Enter" && !e.nativeEvent.isComposing && matches.length===1 && !pending) void add(matches[0])
        }}/>
      <Select aria-label={label} disabled={pending || !matches.length} value="" onChange={e=>void add(e.target.value)}>
        <option disabled value="">{pending ? "…" : matches.length ? (zh ? "添加文档" : "Add note")+" ("+matches.length+")" : zh ? "没有可添加的文档" : "No matching notes"}</option>
        {matches.map(path=><option key={path} value={path}>{path.slice(root.length+1)}</option>)}
      </Select>
    </div> : <p role="alert">{zh ? "请先打开工作区文件夹。" : "Open a workspace folder first."}</p>}
    <div className="reference-list">
      {items.map((item,i)=><section key={item.name}>
        <header><strong>{item.name}</strong><small>{item.text.length} / {originals[i].text.length}</small>
          <button disabled={pending} onClick={()=>{edited.current.delete(item.name); rebalance(originals.filter((_,n)=>i!==n))}}>{zh ? "移除" : "Remove"}</button>
        </header>
        <textarea aria-label={item.name} value={item.text} disabled={pending} onChange={e=>{
          edited.current.add(item.name)
          setItems(items.map(f=>f===item?{...f,text:e.target.value}:f))
        }}/>
      </section>)}
    </div>
    <textarea aria-label={zh ? "写作指令" : "Instruction"} placeholder={zh ? "希望 AI 如何使用这些资料？" : "How should these notes be used?"} value={prompt} onChange={e=>setPrompt(e.target.value)}/>
    {error && <p role="alert">{error}</p>}
    <footer><span style={{color:body.length>CONTEXT_CHAR_LIMIT?"var(--danger)":undefined}}>{body.length.toLocaleString()} / {CONTEXT_CHAR_LIMIT.toLocaleString()}</span>
      <button className="tool-primary" disabled={busy || pending || !prompt.trim() || !items.length || items.some(i=>!i.text.trim()) || body.length>CONTEXT_CHAR_LIMIT}
        onClick={send}>{zh ? "确认发送" : "Confirm and send"}</button></footer>
  </dialog>,document.body)
}
