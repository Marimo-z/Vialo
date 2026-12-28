import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react"
import { TipButton } from "../../shared/ui/Tip"
import { documents } from "../../shared/docs"
import { editorBridge } from "./bridge"
import { collectMatches, replaceMatches, setFindHighlightsEffect } from "./find"
import { replaceShortcut } from "../../shared/lib/panelShortcuts"
import { t } from "../../shared/i18n"
import { activeReadOnly, useWorkspace } from "../workspace/store"

export function FindBar() {
  const open = useWorkspace((state) => state.findOpen)
  const replaceOpen = useWorkspace((state) => state.replaceOpen)
  const readOnly = useWorkspace(activeReadOnly)
  const activeId = useWorkspace((state) => state.activeId)
  const [query, setQuery] = useState("")
  const [replacement, setReplacement] = useState("")
  const [caseSensitive, setCaseSensitive] = useState(false)
  const [regexp, setRegexp] = useState(false)
  const request = useWorkspace(state => state.findRequest)
  const input = useRef<HTMLInputElement>(null)
  const replaceInput = useRef<HTMLInputElement>(null)
  const [requestedIndex, setIndex] = useState(0)
  const [version, setVersion] = useState(0)
  const text = useSyncExternalStore(
    (listener) => documents.subscribe(listener),
    () => open ? documents.get(activeId)?.text ?? "" : "",
    () => "",
  )

  useLayoutEffect(() => {
    if (!open) return
    const view = editorBridge.current?.view
    const range = view?.state.selection.main
    if (view && range && !range.empty && range.to - range.from <= 1024) {
      const selected = view.state.sliceDoc(range.from, range.to)
      if (!/[\r\n]/.test(selected) && selected !== query) {
        setQuery(selected)
        setRegexp(false)
        const hits = collectMatches(view, { query: selected, caseSensitive, regexp: false })
        setIndex(Math.max(0, hits?.findIndex(hit => hit.from === range.from) ?? 0))
      }
    }
    input.current?.focus()
    input.current?.select()
  }, [open, request])

  const matches = useMemo(() => {
    const view = editorBridge.current?.view
    if (!open || !view) return []
    return collectMatches(view, { query, caseSensitive, regexp })
  }, [activeId, caseSensitive, open, query, regexp, text, version])

  const total = matches?.length ?? 0
  const index = Math.max(0, Math.min(requestedIndex, total - 1))
  useEffect(() => {
    if (requestedIndex !== index) setIndex(index)
  }, [requestedIndex, index])

  useEffect(() => {
    const view = editorBridge.current?.view
    const match = matches?.[index]
    if (!view || !match) return
    view.scrollDOM.dispatchEvent(new Event("vialo-navigate"))
    view.dispatch({ selection: { anchor: match.from, head: match.to }, scrollIntoView: true })
    // Re-run when the query or the requested match changes, not on every keystroke.
  }, [activeId, open, caseSensitive, index, query, regexp, version])

  useEffect(() => {
    const view = editorBridge.current?.view
    if (!view) return
    if (!open || !matches?.length) {
      view.dispatch({ effects: setFindHighlightsEffect.of(null) })
      return
    }
    view.dispatch({
      effects: setFindHighlightsEffect.of({
        matches,
        active: Math.max(0, Math.min(index, matches.length - 1)),
      }),
    })
  }, [index, matches, open])

  if (!open) return null
  const invalid = matches === null
  const list = matches ?? []

  function step(direction: number) {
    if (!list.length) return
    setIndex((index + direction + list.length) % list.length)
    setVersion((current) => current + 1)
  }

  function replaceCurrent(all = false) {
    const view = editorBridge.current?.view
    const match = list[index]
    if (!view || !match || readOnly || view.state.readOnly || editorBridge.current?.getDocument()?.id !== activeId) return
    replaceMatches(view, list, replacement, all ? undefined : match)
    // Skip occurrences inside the newly inserted text, even when replacing a word with itself.
    if (!all) {
      const next = collectMatches(view, { query, caseSensitive, regexp })
      const end = match.from + replacement.length
      setIndex(Math.max(0, next?.findIndex(hit => hit.from >= end && (hit.from > match.from || match.to > match.from)) ?? 0))
    } else setIndex(0)
    setVersion(current => current + 1)
  }

  return (
    <form
      className="findbar"
      onKeyDown={event => {
        if (event.key !== "Enter" || !(event.target instanceof HTMLInputElement)) return
        if (event.nativeEvent.isComposing || event.keyCode === 229) return
        event.preventDefault()
        if (event.target === replaceInput.current) replaceCurrent()
        else step(event.shiftKey ? -1 : 1)
      }}
      onSubmit={(event) => {
        event.preventDefault()
        step(1)
      }}
    >
      <div className="find-layout">
        <input aria-label={t("find")} ref={input} id="vialo-find" onChange={(event) => { setQuery(event.target.value); setIndex(0) }} placeholder={t("searchPlaceholder")} value={query} />
        <div className="find-actions">
          <div className="find-group">
            <TipButton className="find-icon" tip={t("caseSensitive")} aria-pressed={caseSensitive}
              onClick={() => setCaseSensitive(value => !value)}>Aa</TipButton>
            <TipButton className="find-icon find-regex" tip={t("useRegex")} aria-pressed={regexp}
              onClick={() => setRegexp(value => !value)}>.*</TipButton>
          </div>
          <div className="find-group">
            <span className="find-count" role="status">{invalid ? t("invalidRegex") : list.length ? `${index + 1}/${list.length}` : t("noMatches")}</span>
            <TipButton className="find-icon" disabled={!total} onClick={() => step(-1)}
              aria-label={t("findPrev")} tip={t("findPrev") + " · Shift+Enter"}>
              <svg aria-hidden="true" viewBox="0 0 16 16"><path d="M2 11 8 4l6 7Z" /></svg>
            </TipButton>
            <TipButton className="find-icon" disabled={!total} onClick={() => step(1)}
              aria-label={t("findNext")} tip={t("findNext") + " · Enter"}>
              <svg aria-hidden="true" viewBox="0 0 16 16"><path d="M2 5h12l-6 7Z" /></svg>
            </TipButton>
          </div>
          <TipButton className="find-replace-toggle" aria-expanded={replaceOpen}
            aria-label={t("replace")} tip={t("replace") + " · " + replaceShortcut}
            disabled={!replaceOpen && (readOnly || !activeId)}
            onClick={() => {
              useWorkspace.setState({ replaceOpen: !replaceOpen })
              if (replaceOpen) input.current?.focus()
            }}>
            {t("replace")} <span aria-hidden="true">{replaceOpen ? "▴" : "▾"}</span>
          </TipButton>
          <TipButton className="find-icon" aria-label={t("close")} tip={t("close") + " · Esc"} onClick={() => {
            useWorkspace.getState().setFind(false)
            editorBridge.current?.view?.focus()
          }}>
            <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
              <path d="M3 3l10 10M13 3 3 13" />
            </svg>
          </TipButton>
        </div>
        {replaceOpen && <div className="find-replace-row">
          <input autoFocus ref={replaceInput} disabled={readOnly} aria-label={t("replacePlaceholder")}
            onChange={event => setReplacement(event.target.value)} placeholder={t("replacePlaceholder")} value={replacement} />
          <div className="find-actions">
            <button type="button" disabled={readOnly || !total} onClick={() => replaceCurrent()}>{t("replaceOne")}</button>
            <button type="button" disabled={readOnly || !total} onClick={() => replaceCurrent(true)}>{t("replaceAll")}</button>
          </div>
        </div>}
      </div>
    </form>
  )
}
