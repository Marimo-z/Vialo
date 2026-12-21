import type { Snippet } from "./knowledge"
import { IconRefresh } from "../../shared/ui/icons"
import { useEffect, useMemo, useRef, useState } from "react"
import { documents } from "../../shared/docs"
import { t } from "../../shared/i18n"
import { useWorkspace } from "../workspace/store"
import { reorderFavorites, toggleFavorite, updateFavorites, useFavorites } from "../workspace/favorites"
import { indexNotes, invalidateIndex, type IndexedNote } from "./knowledge"
import { noteTitle, pathStartsWith, samePath } from "../../shared/lib/paths"
import { openBacklink, openPath } from "../workspace/workspace"
import "./knowledge.css"

const icons = {
  favorites: "M10 2l2.4 5 5.6.8-4 4 .9 5.6L10 14.7l-4.9 2.7.9-5.6-4-4L7.6 7Z",
  tags: "M8 3 5 17M15 3l-3 14M3 7h15M2 13h15",
  backlinks: "M8 6H5a4 4 0 0 0 0 8h3M12 6h3a4 4 0 0 1 0 8h-3M6 10h8",
}
type Panel = keyof typeof icons
type Note = Pick<IndexedNote, "title" | "path"> & { snippet?: Snippet; count?: number }

function Star({ filled }: { filled: boolean }) {
  return <svg aria-hidden="true" viewBox="0 0 20 20" width="16" height="16"
    fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
    <path d={icons.favorites} />
  </svg>
}

export function Knowledge({ root, path }: { root: string; path: string | null }) {
  const labels = { favorites: t("favoriteList"), tags: t("fmTags"), backlinks: t("backlinkList") }
  const [panel, setPanel] = useState<Panel>()
  const [tag, setTag] = useState("")
  const [index, setIndex] = useState<Awaited<ReturnType<typeof indexNotes>>>()
  const { paths: saved, missing, error: favoriteError } = useFavorites(root)
  const request = useWorkspace(state => state.tagRequest)
  const [filter, setFilter] = useState("")
  const [drag, setDrag] = useState<{ from: string; to: string }>()
  const [indexError, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const tagScroll = useRef(0)
  const bar = useRef<HTMLDivElement>(null)
  const active = path && pathStartsWith(path, root) ? path : null
  const needsIndex = panel === "tags" || (panel === "backlinks" && !!active)

  const error = panel === "favorites" ? favoriteError : indexError
  useEffect(() => {
    if (request?.root !== root) return
    tagScroll.current = 0
    setTag(request.tag)
    setFilter("")
    setPanel("tags")
    useWorkspace.setState({ tagRequest: null })
  }, [request, root])

  useEffect(() => {
    if (panel !== "favorites") return
    const refresh = () => { void updateFavorites(root) }
    let timer = 0
    const update = () => {
      clearTimeout(timer)
      timer = window.setTimeout(refresh, 250)
    }
    refresh()
    window.addEventListener("vialo-index", update)
    return () => { clearTimeout(timer); window.removeEventListener("vialo-index", update) }
  }, [panel, root])

  useEffect(() => {
    if (!needsIndex) { setBusy(false); setError(""); return }
    let revision = 0
    let timer = 0
    async function read() {
      const id = ++revision
      setBusy(true)
      setError("")
      try {
        const result = await indexNotes(root)
        if (id === revision) setIndex(result)
      } catch (err) {
        if (id === revision) setError(String(err))
      } finally {
        if (id === revision) setBusy(false)
      }
    }
    const update = () => {
      revision++
      clearTimeout(timer)
      timer = window.setTimeout(read, 350)
    }
    void read()
    const stop = documents.onContentChange(update)
    window.addEventListener("vialo-index", update)
    return () => {
      revision++
      stop()
      clearTimeout(timer)
      window.removeEventListener("vialo-index", update)
    }
  }, [root, needsIndex])

  const groups = useMemo(() => {
    const map = new Map<string, Note[]>()
    for (const note of index?.notes ?? []) {
      for (const name of new Set(note.tags)) {
        const notes = map.get(name) ?? []
        notes.push(note)
        map.set(name, notes)
      }
    }
    return [...map].sort(([a, left], [b, right]) => right.length - left.length || a.localeCompare(b))
  }, [index])
  const selected = groups.find(([name]) => name === tag)
  const starred = active && saved.some(item => samePath(item, active))
  const rows: Note[] = panel === "favorites" ? saved.map(item => ({ path: item, title: noteTitle(item, "") }))
    : panel === "tags" ? selected?.[1] ?? []
    : panel === "backlinks" && active ? index?.notes.flatMap(note => {
      if (samePath(note.path, active)) return []
      const hits = note.targets.filter(target => samePath(target, active))
      return hits.length ? [{ ...note, count: hits.length, snippet: note.snippets.get(hits[0]) }] : []
    }) ?? [] : []
  const searchable = panel === "tags" && !selected && groups.length > 15
  const shown = searchable ? groups.filter(([name]) => name.toLowerCase().includes(filter.trim().toLowerCase())) : groups
  const loading = needsIndex && busy && !index
  const count = panel === "tags" && !selected ? shown.length : rows.length

  function move(from: string, to: string) {
    if (from !== to) void updateFavorites(root, paths => reorderFavorites(paths, from, to))
  }

  function close() {
    bar.current?.querySelector<HTMLButtonElement>('[aria-expanded="true"]')?.focus()
    setPanel(undefined)
  }

  return <div className="knowledge" onKeyDown={event => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return
    if (!panel || event.key !== "Escape" || event.nativeEvent.isComposing) return
    event.stopPropagation()
    event.preventDefault()
    if (panel === "tags" && selected) setTag("")
    else if (searchable && filter) { tagScroll.current = 0; setFilter("") }
    else close()
  }}>
    {panel && <section id="knowledge-panel" aria-label={labels[panel]}>
      <header>
        <strong>{labels[panel]} <small>{loading ? "…" : count}</small></strong>
        {(needsIndex || (panel === "favorites" && favoriteError)) && <button disabled={needsIndex && busy} onClick={() => {
          if (panel === "favorites") void updateFavorites(root)
          else invalidateIndex([root])
        }}
          aria-label={needsIndex ? t("refreshIndex") : t("refresh")} data-tip={needsIndex ? t("refreshIndex") : t("refresh")}><IconRefresh width={16} height={16} /></button>}
        {panel === "favorites" && active && <button type="button" className="knowledge-star" aria-pressed={!!starred}
          aria-label={t(starred ? "unstarCurrent" : "starCurrent")}
          data-tip={t(starred ? "unstarCurrent" : "starCurrent")}
          onClick={() => void toggleFavorite(root, active)}>
          <Star filled={!!starred} />
        </button>}
      </header>
      {panel === "backlinks" && active && <div className="knowledge-target" data-tip={active}>
        {noteTitle(active, "")}
      </div>}
      {panel === "tags" && selected && <button className="knowledge-action knowledge-back" onClick={() => setTag("")}>
        <svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M10 3 5 8l5 5"/></svg>
        <span>{t("allTags")}</span>
        <span className="knowledge-selected-tag" data-tip-overflow="" data-tip={tag}>#{tag}</span>
      </button>}
      {searchable && <input className="knowledge-filter" type="search" value={filter}
        onChange={event => { tagScroll.current = 0; setFilter(event.target.value) }} placeholder={t("search")} aria-label={t("search") + " " + labels.tags} />}
      <div className="knowledge-list" onScroll={event => {
        if (panel === "tags" && !selected) tagScroll.current = event.currentTarget.scrollTop
      }} ref={node => {
        if (node && panel === "tags" && !selected) node.scrollTop = tagScroll.current
      }} data-panel={panel} key={panel + tag + (panel === "backlinks" ? path : "")}>
        {error && <p role="alert" data-tip={error}>{panel === "favorites" ? t("favoriteFailed") : t("indexFailed")}</p>}
        {loading ? <p role="status">{t("loading")}…</p> :
          !count && !error && !searchable && <p>{panel === "favorites"
            ? t("emptyFavorites")
            : panel === "tags" ? t("emptyTags")
            : t(active ? "emptyBacklinks" : "noWorkspaceNote")}</p>}
        {searchable && !shown.length && <p>{t("noMatches")}</p>}
        {panel === "tags" && !selected && shown.map(([name, notes]) =>
          <button className="knowledge-tag" data-tip-overflow="" data-tip={name} key={name} onClick={event => {
            tagScroll.current = event.currentTarget.parentElement?.scrollTop ?? 0
            setTag(name)
          }}>
            <span>#{name}</span><small>{notes.length}</small>
          </button>)}
        {rows.map(note => {
          const relative = note.path.slice(root.replace(/[\\/]+$/, "").length + 1)
          const favorite = panel === "favorites"
          const unavailable = favorite && missing.includes(note.path)
          const moving = drag && drag.from !== drag.to && drag.to === note.path
          return <div className="knowledge-row" key={note.path} data-file={note.path}
            data-drop={moving ? (saved.indexOf(drag.from) < saved.indexOf(drag.to) ? "after" : "before") : undefined}>
            {favorite && saved.length > 1 && <button className="knowledge-grip"
              data-tip={t("favoriteOrder")} aria-label={t("favoriteOrder") + " " + relative}
              onPointerDown={event => {
                if (event.button !== 0) return
                event.currentTarget.setPointerCapture(event.pointerId)
                setDrag({ from: note.path, to: note.path })
              }}
              onPointerMove={event => {
                if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
                const list = event.currentTarget.closest(".knowledge-list")!
                const rect = list.getBoundingClientRect()
                if (event.clientY < rect.top + 14) list.scrollTop -= 10
                if (event.clientY > rect.bottom - 14) list.scrollTop += 10
                const row = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>(".knowledge-row")
                setDrag({ from: note.path, to: row?.dataset.file ?? note.path })
              }}
              onPointerUp={() => { if (drag) move(drag.from, drag.to); setDrag(undefined) }}
              onLostPointerCapture={() => setDrag(undefined)}
              onKeyDown={event => {
                if (!["ArrowUp", "ArrowDown"].includes(event.key)) return
                event.preventDefault()
                const target = saved[saved.indexOf(note.path) + (event.key === "ArrowUp" ? -1 : 1)]
                if (target) move(note.path, target)
              }}>
              <svg aria-hidden="true" width="14" height="16" viewBox="0 0 14 16" fill="currentColor">
                {[3, 8, 13].map(y => <g key={y}><circle cx="4.5" cy={y} r="1.2" /><circle cx="9.5" cy={y} r="1.2" /></g>)}
              </svg>
            </button>}
            <button className="knowledge-note" disabled={unavailable} data-tip={note.snippet ? note.snippet.before + note.snippet.label + note.snippet.after : note.path}
              aria-current={active && samePath(active, note.path) ? "page" : undefined}
              onClick={() => void (panel === "backlinks" && active ? openBacklink(note.path, active) : openPath(note.path))}>
              <span>{note.title}{note.count && note.count > 1 ? " × " + note.count : ""}</span>
              {unavailable && <small>{t("missingFile")}</small>}
              {note.snippet && <small className="knowledge-context">{note.snippet.before}<mark>{note.snippet.label}</mark>{note.snippet.after}</small>}
              {(/[\\/]/.test(relative) || note.title !== noteTitle(note.path, "")) && <small>{relative}</small>}
            </button>
            {panel === "favorites" && <button className="knowledge-unstar" aria-label={t("removeFavorite") + " " + relative}
              data-tip={t("removeFavorite")} onClick={() => void toggleFavorite(root, note.path)}>
              <Star filled />
            </button>}
          </div>
        })}
        {needsIndex && !!index?.skipped.length && <p data-tip={index.skipped.join("\n")}>{t("indexSkipped")} · {index.skipped.length}</p>}
      </div>
    </section>}
    <div className="knowledge-bar" ref={bar}>
      {(Object.keys(icons) as Panel[]).map(name => <button key={name} aria-label={labels[name]}
        aria-expanded={panel === name} aria-controls={panel === name ? "knowledge-panel" : undefined}
        onClick={() => {
          tagScroll.current = 0
          setFilter("")
          setTag("")
          setPanel(panel === name ? undefined : name)
        }}>
        <svg aria-hidden="true" viewBox="0 0 20 20" stroke="currentColor" fill="none" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d={icons[name]} />
        </svg>
        <span>{labels[name]}</span>
      </button>)}
    </div>
  </div>
}
