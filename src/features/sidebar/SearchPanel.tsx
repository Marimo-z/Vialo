import { useEffect, useRef, useState } from "react"
import { api } from "../../shared/api"
import { t } from "../../shared/i18n"
import { documents } from "../../shared/docs"
import { pathStartsWith, joinUnder } from "../../shared/lib/paths"
import { baseName } from "../../shared/lib/paths"
import { searchRanges } from "../../shared/lib/search"
import { useWorkspace } from "../workspace/store"
import { openPathAtLine } from "../workspace/workspace"

function snippet(text: string, query: string, sensitive: boolean, highlight?: [number, number] | null) {
  if (highlight) {
    const [start, length] = highlight
    return <>{text.slice(0, start)}<mark>{text.slice(start, start + length)}</mark>{text.slice(start + length)}</>
  }
  const parts = []
  let start = 0
  for (const { from, to } of searchRanges(text, query, sensitive)) {
    parts.push(text.slice(start, from), <mark key={from}>{text.slice(from, to)}</mark>)
    start = to
  }
  return [...parts, text.slice(start)]
}

export function SearchPanel() {
  const root = useWorkspace((state) => state.root)
  const query = useWorkspace(state => state.searchQuery)
  const options = useWorkspace(state => state.searchOptions)
  const { sensitive, regex, directory } = options
  const change = (patch: Partial<typeof options>) => useWorkspace.setState({
    searchOptions: { ...options, ...patch }, searchCache: null, searchScroll: 0,
  })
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
      const scope = directory.trim() ? joinUnder(root, directory.trim()) : root
      if (!scope || !pathStartsWith(scope, root)) {
        setFailed(true)
        setBusy(false)
        return
      }
      const drafts = Object.fromEntries(useWorkspace.getState().tabs
        .filter(tab => tab.path && pathStartsWith(tab.path, scope) && documents.isDirty(tab.id))
        .map(tab => [tab.path!, documents.get(tab.id)!.text]))
      void api
        .searchNotes(scope, trimmed, { sensitive, regex, drafts })
        .then((result) => {
          if (token !== request.current) return
          const hits = result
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
  }, [query, root, revision, options])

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
      <div className="search-options">
        <button type="button" data-tip={t("matchCase")} aria-label={t("matchCase")} aria-pressed={sensitive} onClick={() => change({ sensitive: !sensitive })}>Aa</button>
        <button type="button" data-tip={t("pattern")} aria-label={t("pattern")} aria-pressed={regex} onClick={() => change({ regex: !regex })}>.*</button>
        <input className="search-input" aria-label={t("scopeDir")} placeholder={t("scopeDir")} value={directory} onChange={event => change({ directory: event.target.value })} />
      </div>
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
            onClick={() => void openPathAtLine(hit.path, hit.line, query.trim(), sensitive, hit.column)}
            type="button"
          >
            <strong>
              {baseName(hit.path)}
              <span>
                {t("lineLabel")} {hit.line}
              </span>
            </strong>
            <span className="search-snippet">{snippet(hit.text, query.trim(), sensitive, hit.highlight)}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
