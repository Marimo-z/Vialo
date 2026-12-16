import { useEffect, useMemo, useState, useSyncExternalStore } from "react"
import { documents } from "../docs"
import { editorBridge } from "../editor/bridge"
import { collectMatches, replaceMatches, setFindHighlightsEffect } from "../editor/find"
import { t } from "../i18n"
import { useWorkspace } from "../store"

export function FindBar() {
  const open = useWorkspace((state) => state.findOpen)
  const replaceOpen = useWorkspace((state) => state.replaceOpen)
  const readOnly = useWorkspace((state) => state.readOnlyMode)
  const activeId = useWorkspace((state) => state.activeId)
  const [query, setQuery] = useState("")
  const [replacement, setReplacement] = useState("")
  const [caseSensitive, setCaseSensitive] = useState(false)
  const [regexp, setRegexp] = useState(false)
  const [index, setIndex] = useState(0)
  const [version, setVersion] = useState(0)
  const text = useSyncExternalStore(
    (listener) => documents.subscribe(listener),
    () => open ? documents.get(activeId)?.text ?? "" : "",
    () => "",
  )

  useEffect(() => {
    if (!open) return
    const input = document.getElementById("vialo-find")
    if (input instanceof HTMLInputElement) input.focus()
  }, [open, replaceOpen])

  const matches = useMemo(() => {
    const view = editorBridge.current?.view
    if (!open || !view) return []
    return collectMatches(view, { query, caseSensitive, regexp })
  }, [activeId, caseSensitive, open, query, regexp, text, version])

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
    setIndex((current) => (current + direction + list.length) % list.length)
    setVersion((current) => current + 1)
  }

  return (
    <form
      className="findbar"
      onSubmit={(event) => {
        event.preventDefault()
        step(1)
      }}
    >
      <input id="vialo-find" onChange={(event) => { setQuery(event.target.value); setIndex(0) }} placeholder={t("searchPlaceholder")} value={query} />
      {replaceOpen ? <input disabled={readOnly} onChange={(event) => setReplacement(event.target.value)} placeholder={t("replacePlaceholder")} value={replacement} /> : null}
      <button aria-pressed={caseSensitive} onClick={() => setCaseSensitive((value) => !value)} type="button">{caseSensitive ? "Aa" : "aa"}</button>
      <button aria-pressed={regexp} onClick={() => setRegexp((value) => !value)} type="button">.*</button>
      <span className="find-count">{invalid ? t("invalidRegex") : list.length ? `${index + 1}/${list.length}` : t("noMatches")}</span>
      <button onClick={() => step(-1)} type="button">{t("findPrev")}</button>
      <button onClick={() => step(1)} type="button">{t("findNext")}</button>
      {replaceOpen ? (
        <>
          <button
            disabled={readOnly}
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
            disabled={readOnly}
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
