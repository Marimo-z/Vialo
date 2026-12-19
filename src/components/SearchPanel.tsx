import { useEffect, useRef, useState } from "react"
import { api } from "../api"
import { t } from "../i18n"
import { documents } from "../docs"
import { pathStartsWith, samePath } from "../lib/paths"
import { baseName } from "../lib/paths"
import { searchRanges } from "../lib/search"
import { useWorkspace } from "../store"
import { openPathAtLine } from "../workspace"

function snippet(text: string, query: string) {
  const parts = []
  let start = 0
  for (const { from, to } of searchRanges(text, query)) {
    parts.push(text.slice(start, from), <mark key={from}>{text.slice(from, to)}</mark>)
    start = to
  }
  return [...parts, text.slice(start)]
}

export function SearchPanel() {
  const root = useWorkspace((state) => state.root)
  const query = useWorkspace(state => state.searchQuery)
  const panel = useRef<HTMLDivElement>(null)
  const [failed, setFailed] = useState(false)
  const cache = useWorkspace(state => state.searchCache)
  const hits = cache?.query === query ? cache.hits : []
  const [busy, setBusy] = useState(false)
  const searched = cache?.query === query
  const input = useRef<HTMLInputElement>(null)
  const request = useRef(0)
  const [revision,refresh] = useState(0)
  useEffect(() => documents.onContentChange(() => refresh(n => n+1)), [])

  useEffect(() => {
    input.current?.focus()
  }, [])

  useEffect(() => {
    // Invalidate in-flight searches whenever the query/root changes (including clear).
    const token = ++request.current
    setFailed(false)
    const trimmed = query.trim()
    if (!root || !trimmed) {
      setBusy(false)
      return
    }
    setBusy(true)
    const timer = window.setTimeout(() => {
      void api
        .searchNotes(root, trimmed)
        .then((result) => {
          if (token !== request.current) return
          const edited = useWorkspace.getState().tabs.filter(tab => tab.path && pathStartsWith(tab.path,root) && documents.isDirty(tab.id))
          const live = edited.flatMap(tab => (documents.get(tab.id)?.text ?? "").split("\n")
            .flatMap((text,i) => text.toLowerCase().includes(trimmed.toLowerCase()) ? [{text,path:tab.path!,line:i+1}] : []))
          const hits = [...live, ...result.filter(hit => !edited.some(tab => samePath(tab.path!,hit.path)))]
          useWorkspace.setState({ searchCache: { query, hits } })
          setBusy(false)
        })
        .catch(() => {
          if (token !== request.current) return
          setFailed(true)
          useWorkspace.setState({ searchCache: null })
          setBusy(false)
        })
    }, 90)
    return () => {
      ++request.current
      window.clearTimeout(timer)
    }
  }, [query, root, revision])

  useEffect(() => {
    if (panel.current && hits.length) panel.current.scrollTop = useWorkspace.getState().searchScroll
  }, [hits])

  if (!root) {
    return (
      <div className="search-panel">
        <p className="muted">{t("searchNoRoot")}</p>
      </div>
    )
  }

  return (
    <div className="search-panel" ref={panel} onScroll={event => {
      if (hits.length) useWorkspace.setState({ searchScroll: event.currentTarget.scrollTop })
    }}>
      <input
        className="search-input"
        onChange={(event) => useWorkspace.setState({ searchQuery: event.target.value, searchScroll: 0, searchCache: null })}
        placeholder={t("globalSearchPlaceholder")}
        ref={input}
        value={query}
      />
      {searched && <small className="muted">{t("globalSearchPlaceholder")} · ≤ 2 MB</small>}
      {failed && <p role="alert" className="muted">{t("searchFailed")}</p>}
      {busy || searched ? (
        <div className="search-meta muted">{busy && !searched ? t("searchSearching") : `${hits.length} ${t("searchHits")}`}</div>
      ) : null}
      <div className="search-hits">
        {!busy && searched && hits.length === 0 ? <p className="muted">{t("searchNoHits")}</p> : null}
        {hits.map((hit) => (
          <button
            className="search-hit"
            key={`${hit.path}:${hit.line}:${hit.text}`}
            onClick={() => void openPathAtLine(hit.path, hit.line, query.trim())}
            type="button"
          >
            <strong>
              {baseName(hit.path)}
              <span>
                {t("lineLabel")} {hit.line}
              </span>
            </strong>
            <span className="search-snippet">{snippet(hit.text, query.trim())}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
