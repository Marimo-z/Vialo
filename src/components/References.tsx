import { useRef, useState } from "react"
import { createPortal } from "react-dom"
import { api } from "../api"
import { editorSnapshot, type AiSnapshot } from "../ai/apply"
import { excerpts, referenceText, type Reference } from "../ai/references"
import { useAiSession } from "../ai/session"
import { CONTEXT_CHAR_LIMIT } from "../ai/types"
import { currentLang } from "../i18n"
import { collectMarkdownFiles, liveNote } from "../knowledge"
import { useWorkspace } from "../store"

export function References() {
  const zh = currentLang().startsWith("zh")
  const root = useWorkspace(s=>s.root)
  const busy = useAiSession(s=>s.busy)
  const modal = useRef<HTMLDialogElement>(null)
  const source = useRef<AiSnapshot | undefined>(undefined)
  const [files,setFiles] = useState<string[]>([])
  const [originals,setOriginals] = useState<Reference[]>([])
  const [items,setItems] = useState<Reference[]>([])
  const [prompt,setPrompt] = useState("")
  const [error,setError] = useState("")
  const [pending,setPending] = useState(false)
  const body = referenceText(items)
  const label = zh ? "引用文档" : "Reference notes"

  async function open() {
    if (!root) return
    source.current = editorSnapshot()
    setItems([]); setOriginals([]); setFiles([]); setError("")
    setPrompt(useAiSession.getState().input)
    modal.current?.showModal()
    setPending(true)
    try { setFiles((await collectMarkdownFiles(root)).map(f=>f.path)) }
    catch(err) { setError(String(err)) }
    finally { setPending(false) }
  }
  async function add(path:string) {
    if (!path || !root) return
    setPending(true); setError("")
    try {
      const text = liveNote(path)?.text ?? (await api.readNote(path)).text
      if (!modal.current?.open) return
      const next = [...originals,{name:path.slice(root.length+1),text}]
      const overhead = referenceText(next.map(f=>({...f,text:""}))).length
      setOriginals(next)
      setItems(excerpts(next,CONTEXT_CHAR_LIMIT-overhead))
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
  if (!root) return null
  return <>
    <button type="button" disabled={busy || pending} onClick={open}>{label}</button>
    {createPortal(<dialog ref={modal} className="version-history references" aria-label={label}
      onClose={()=>{setItems([]);setOriginals([]);source.current=undefined}}>
      <header><strong>{label}</strong><button onClick={()=>modal.current?.close()}>{zh ? "取消" : "Cancel"}</button></header>
      <p>{zh ? "本次仅附加下方节选，不附加聊天记录或其他正文。添加文档会重新分配节选，请在选完后编辑。" :
        "Only the excerpts below are attached. No chat history or other text. Adding a file reallocates excerpts, so edit after selecting files."}</p>
      <select aria-label={label} disabled={pending} value="" onChange={e=>void add(e.target.value)}>
        <option disabled value="">{zh ? "选择工作区文档…" : "Choose a note…"}</option>
        {files.map(path=><option key={path} value={path} disabled={originals.some(f=>f.name===path.slice(root.length+1))}>{path.slice(root.length+1)}</option>)}
      </select>
      {items.map((item,i)=><section key={item.name}>
        <header>{item.name} · {item.text.length}/{originals[i].text.length}
          <button disabled={pending} onClick={()=>{setItems(items.filter(f=>f!==item));setOriginals(originals.filter((_,n)=>i!==n))}}>{zh ? "移除" : "Remove"}</button>
        </header>
        <textarea aria-label={item.name} value={item.text} disabled={pending} onChange={e=>setItems(items.map(f=>f===item?{...f,text:e.target.value}:f))}/>
      </section>)}
      <textarea aria-label={zh ? "写作指令" : "Instruction"} placeholder={zh ? "输入写作指令" : "Enter an instruction"} value={prompt} onChange={e=>setPrompt(e.target.value)}/>
      {error && <p role="alert">{error}</p>}
      <footer>{body.length} / {CONTEXT_CHAR_LIMIT} <button disabled={busy || pending || !prompt.trim() || !items.length || items.some(i=>!i.text.trim()) || body.length>CONTEXT_CHAR_LIMIT}
        onClick={send}>{zh ? "确认发送" : "Confirm and send"}</button></footer>
    </dialog>,document.body)}
  </>
}
