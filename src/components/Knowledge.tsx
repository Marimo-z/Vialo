import { useEffect, useState } from "react"
import { documents } from "../docs"
import { currentLang } from "../i18n"
import { favorites, indexNotes, invalidateIndex, saveFavorites } from "../knowledge"
import { noteTitle, samePath } from "../lib/paths"
import { openPath } from "../workspace"

export function Knowledge({root,path}:{root:string;path:string|null}) {
  const zh = currentLang().startsWith("zh")
  const [open,setOpen] = useState(false)
  const [index,setIndex] = useState<Awaited<ReturnType<typeof indexNotes>>>()
  const [revision,refresh] = useState(0)
  const [tag,setTag] = useState("")
  const [error,setError] = useState("")
  const saved = favorites(root)
  useEffect(() => {
    if (!open) return
    let stale = false
    let timer = 0
    const update = () => { clearTimeout(timer); timer = window.setTimeout(() => refresh(v=>v+1),350) }
    const stop = documents.onContentChange(update)
    window.addEventListener("vialo-index",update)
    window.addEventListener("vialo-favorites",update)
    setError("")
    void indexNotes(root).then(result => { if (!stale) setIndex(result) })
      .catch(err => { if (!stale) setError(String(err)) })
    return () => { stale=true; stop(); clearTimeout(timer); window.removeEventListener("vialo-index",update); window.removeEventListener("vialo-favorites",update) }
  },[root,path,open,revision])
  const notes = index?.notes ?? []
  const backlinks = path ? notes.filter(n=>n.targets.some(target=>samePath(target,path))) : []
  return <details className="knowledge" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary>{zh ? "收藏、标签与反向引用" : "Favorites, tags & backlinks"}</summary>
    {open && <>
      {path && <button onClick={()=>{
        try {
          saveFavorites(root,saved.includes(path) ? saved.filter(p=>p!==path) : [...saved,path])
          refresh(v=>v+1)
        } catch(err) { setError(String(err)) }
      }}>{saved.includes(path) ? (zh ? "★ 取消收藏" : "★ Unfavorite") : (zh ? "☆ 收藏本文" : "☆ Favorite")}</button>}
      <button onClick={()=>{invalidateIndex();refresh(v=>v+1)}}>{zh ? "刷新" : "Refresh"}</button>
      {error && <p role="alert">{error}</p>}
      {saved.map(p=><button className="knowledge-note" key={p} title={p} onClick={()=>void openPath(p)}>★ {noteTitle(p,"")}</button>)}
      <div>{Array.from(new Set(notes.flatMap(n=>n.tags))).map(t=><button key={t} aria-pressed={t===tag} onClick={()=>setTag(t===tag?"":t)}>#{t}</button>)}</div>
      {tag && notes.filter(n=>n.tags.includes(tag)).map(n=><button className="knowledge-note" key={n.path} title={n.path} onClick={()=>void openPath(n.path)}>{n.title}</button>)}
      <p>{zh ? "反向引用" : "Backlinks"} · {index ? backlinks.length : "…"}</p>
      {backlinks.map(n=><button key={n.path} className="knowledge-note" title={n.path} onClick={()=>void openPath(n.path)}>{n.path.slice(root.length+1)}</button>)}
      {!!index?.skipped.length && <p title={index.skipped.join("\n")}>{zh ? "未读取" : "Skipped"} · {index.skipped.length}</p>}
    </>}
  </details>
}
