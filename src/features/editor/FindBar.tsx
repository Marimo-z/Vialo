import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react"
import { documents } from "../../shared/docs"
import { editorBridge } from "./bridge"
import { collectMatches, replaceMatches, setFindHighlightsEffect } from "./find"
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

  return (
    <form
      className="findbar"
      onKeyDown={event => {
        if (event.key !== "Enter" || !(event.target instanceof HTMLInputElement)) return
        if (event.nativeEvent.isComposing || event.keyCode === 229) return
        event.preventDefault()
        step(event.shiftKey ? -1 : 1)
      }}
      onSubmit={(event) => {
        event.preventDefault()
        step(1)
      }}
    >
      <input ref={input} id="vialo-find" onChange={(event) => { setQuery(event.target.value); setIndex(0) }} placeholder={t("searchPlaceholder")} value={query} />
      {replaceOpen ? <input disabled={readOnly} onChange={(event) => setReplacement(event.target.value)} placeholder={t("replacePlaceholder")} value={replacement} /> : null}
      <button aria-pressed={caseSensitive} onClick={() => setCaseSensitive((value) => !value)} type="button">{caseSensitive ? "Aa" : "aa"}</button>
      <button aria-pressed={regexp} onClick={() => setRegexp((value) => !value)} type="button">.*</button>
      <span className="find-count">{invalid ? t("invalidRegex") : list.length ? `${index + 1}/${list.length}` : t("noMatches")}</span>
      <button disabled={!total} onClick={() => step(-1)} type="button">{t("findPrev")}</button>
      <button disabled={!total} onClick={() => step(1)} type="button">{t("findNext")}</button>
      {replaceOpen ? (
        <>
          <button
            disabled={readOnly || !total}
            onClick={() => {
              const view = editorBridge.current?.view
              const match = list[index]
              if (!view || !match) return
              replaceMatches(view, list, replacement, match)
              setVersion((current) => current + 1)
            }}
            type="button"
          >
            {t("replaceOne")}
          </button>
          <button
            disabled={readOnly || !total}
            onClick={() => {
              const view = editorBridge.current?.view
              if (!view || !list.length) return
              replaceMatches(view, list, replacement)
              setVersion((current) => current + 1)
            }}
            type="button"
          >
            {t("replaceAll")}
          </button>
        </>
      ) : null}
      <button onClick={() => {
        useWorkspace.getState().setFind(false)
        editorBridge.current?.view?.focus()
      }} type="button">{t("close")}</button>
    </form>
  )
}
