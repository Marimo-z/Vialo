import { useEffect, useRef, useState, type RefObject } from "react"
import { api } from "../../shared/api"
import { t } from "../../shared/i18n"
import { documents } from "../../shared/docs"
import { PanelIcon } from "./WorkspaceItems"
import { baseName, pathStartsWith, joinUnder } from "../../shared/lib/paths"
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

function SearchField({ icon, label, value, field, onChange }: {
  icon: "search" | "folder"
  label: string
  value: string
  field: RefObject<HTMLInputElement | null>
  onChange: (value: string) => void
}) {
  return (
    <div className={icon === "folder" ? "search-field search-scope" : "search-field"}
      onClick={event => { if (event.target === event.currentTarget) field.current?.focus() }}>
      <PanelIcon name={icon} />
      <input ref={field} className={icon === "search" ? "search-input" : undefined}
        aria-label={label} placeholder={label} value={value} spellCheck={false}
        onChange={event => onChange(event.target.value)} />
      {value && (
        <button type="button" data-tip={t("aiClearInput")} aria-label={t("aiClearInput") + " · " + label}
          onClick={() => {
            onChange("")
            field.current?.focus()
          }}>
          <PanelIcon name="close" />
        </button>
      )}
    </div>
  )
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
  const [error, setError] = useState<"outside" | "invalidRegex" | "notFolder" | "searchFailed" | null>(null)
  const scopeInput = useRef<HTMLInputElement>(null)
  const setQuery = (searchQuery: string) => useWorkspace.setState({ searchQuery, searchScroll: 0, searchCache: null })
  const cache = useWorkspace(state => state.searchCache)
  const hits = cache?.query === query ? cache.hits : []
  const [busy, setBusy] = useState(false)
  const searched = cache?.query === query
  const input = useRef<HTMLInputElement>(null)
  const request = useRef(0)
  const [revision, refresh] = useState(0)
  useEffect(() => documents.onContentChange(() => refresh(n => n + 1)), [])

  useEffect(() => {
    input.current?.focus()
  }, [root])

  useEffect(() => {
    // Invalidate in-flight searches whenever the query/root changes (including clear).
    const token = ++request.current
    setError(null)
    const trimmed = query.trim()
    if (!root || !trimmed) {
      setBusy(false)
      return
    }
    setBusy(true)
    const timer = window.setTimeout(() => {
      const scope = directory.trim() ? joinUnder(root, directory.trim()) : root
      if (!scope || !pathStartsWith(scope, root)) {
        setError("outside")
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
          useWorkspace.setState({ searchCache: { query, hits: result } })
          setBusy(false)
        })
        .catch((reason) => {
          if (token !== request.current) return
          setError(reason === "invalid-pattern" ? "invalidRegex" : reason === "not-folder" ? "notFolder" : "searchFailed")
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
    <div className="search-panel" role="search" onKeyDown={event => {
      if (event.nativeEvent.isComposing || event.keyCode === 229 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
      const target = event.target
      const inField = target instanceof HTMLInputElement
      const hit = target instanceof HTMLElement ? target.closest(".search-hit") : null
      if (event.key === "Escape") {
        if (target === scopeInput.current && directory) change({ directory: "" })
        else if (target === input.current && query) setQuery("")
        else input.current?.focus()
      } else if (inField && event.key === "Enter" && !busy && hits.length) {
        panel.current?.querySelector<HTMLButtonElement>(".search-hit")?.click()
      } else if (event.key === "ArrowDown" && (inField || hit)) {
        const next = hit ? hit.nextElementSibling : panel.current?.querySelector(".search-hit")
        if (!(next instanceof HTMLButtonElement)) return
        next.focus()
      } else if (event.key === "ArrowUp" && hit) {
        const prev = hit.previousElementSibling
        if (prev instanceof HTMLButtonElement) prev.focus()
        else input.current?.focus()
      } else return
      event.preventDefault()
    }}>
      <div className="search-controls">
        <SearchField icon="search" label={t("globalSearchPlaceholder")} field={input} value={query} onChange={setQuery} />
        <div className="search-options" onMouseDown={event => {
          // Clicking a filter should keep the insertion point in the current field.
          if (event.target instanceof HTMLButtonElement && event.target.hasAttribute("aria-pressed") &&
              (document.activeElement === input.current || document.activeElement === scopeInput.current)) event.preventDefault()
        }}>
          <SearchField icon="folder" label={t("scopeDir")} field={scopeInput} value={directory} onChange={directory => change({ directory })} />
          <button type="button" data-tip={t("matchCase")} aria-label={t("matchCase")} aria-pressed={sensitive}
            onClick={() => change({ sensitive: !sensitive })}>Aa</button>
          <button type="button" data-tip={t("pattern")} aria-label={t("pattern")} aria-pressed={regex}
            onClick={() => change({ regex: !regex })}>.*</button>
        </div>
        {error && <div role="alert" className="search-error">{t(error)}</div>}
        {(busy || hits.length > 0) && <div className="search-meta" role="status">
          <span>{busy && !hits.length ? t("searchSearching") : `${hits.length} ${t("searchHits")}`}</span>
          <span>MD / TXT · ≤ 2 MB</span>
        </div>}
      </div>
      <div className="search-hits" ref={panel} onScroll={event => {
        if (hits.length) useWorkspace.setState({ searchScroll: event.currentTarget.scrollTop })
      }}>
        {!busy && searched && !hits.length && <div className="search-empty" role="status">{t("searchNoHits")}</div>}
        {hits.map((hit) => (
          <button
            className="search-hit"
            key={`${hit.path}:${hit.line}:${hit.text}`}
            onClick={() => void openPathAtLine(hit.path, hit.line, query.trim(), sensitive, hit.column)}
            type="button"
          >
            <strong>
              <span className="search-name" data-tip={hit.path}>{baseName(hit.path)}</span>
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
