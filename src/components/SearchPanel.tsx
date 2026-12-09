import { useEffect, useRef, useState } from "react"
import { api, type SearchHit } from "../api"
import { t } from "../i18n"
import { baseName } from "../lib/paths"
import { useWorkspace } from "../store"
import { openPathAtLine } from "../workspace"

export function SearchPanel() {
  const root = useWorkspace((state) => state.root)
  const [query, setQuery] = useState("")
  const [hits, setHits] = useState<SearchHit[]>([])
  const [busy, setBusy] = useState(false)
  const [searched, setSearched] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const request = useRef(0)

  useEffect(() => {
    input.current?.focus()
  }, [])

  useEffect(() => {
    // Invalidate in-flight searches whenever the query/root changes (including clear).
    const token = ++request.current
    if (!root) {
      setHits([])
      setSearched(false)
      setBusy(false)
      return
    }
    const trimmed = query.trim()
    if (!trimmed) {
      setHits([])
      setSearched(false)
      setBusy(false)
      return
    }
    setBusy(true)
    const timer = window.setTimeout(() => {
      void api
        .searchNotes(root, trimmed)
        .then((result) => {
          if (token !== request.current) return
          setHits(result)
          setSearched(true)
          setBusy(false)
        })
        .catch(() => {
          if (token !== request.current) return
          setHits([])
          setSearched(true)
          setBusy(false)
        })
    }, 220)
    return () => window.clearTimeout(timer)
  }, [query, root])

  if (!root) {
    return (
      <div className="search-panel">
        <p className="muted">{t("searchNoRoot")}</p>
      </div>
    )
  }

  return (
    <div className="search-panel">
      <input
        className="search-input"
        onChange={(event) => setQuery(event.target.value)}
        placeholder={t("globalSearchPlaceholder")}
        ref={input}
        value={query}
      />
      {busy || searched ? (
        <div className="search-meta muted">{busy ? t("searchSearching") : `${hits.length} ${t("searchHits")}`}</div>
      ) : null}
      <div className="search-hits">
        {!busy && searched && hits.length === 0 ? <p className="muted">{t("searchNoHits")}</p> : null}
        {hits.map((hit) => (
          <button
            className="search-hit"
            key={`${hit.path}:${hit.line}:${hit.text}`}
            onClick={() => void openPathAtLine(hit.path, hit.line)}
            type="button"
          >
            <strong>
              {baseName(hit.path)}
              <span>
                {t("lineLabel")} {hit.line}
              </span>
            </strong>
            <span className="search-snippet">{hit.text}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
