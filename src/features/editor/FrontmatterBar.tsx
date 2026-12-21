import { IconClose } from "../../shared/ui/icons"
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react"
import { documents } from "../../shared/docs"
import { editorBridge } from "./bridge"
import { applyFrontMatterFields, readFrontMatter, splitTags, type FrontMatterFields } from "./frontmatter"
import { indexNotes } from "../knowledge/knowledge"
import { t } from "../../shared/i18n"
import { useWorkspace } from "../workspace/store"

const fields = [
  { key: "title", label: "fmTitle", icon: "M3 6V3h14v3M10 3v14M7 17h6" },
  { key: "tags", label: "fmTags", icon: "M8 3 5 17M15 3l-3 14M3 7h15M2 13h15" },
  { key: "date", label: "fmDate", icon: "M3 5h14v12H3zM3 9h14M7 3v4M13 3v4" },
] as const

function TagInput({ value, change }: { value: string; change: (value: string) => void }) {
  const [draft, setDraft] = useState("")
  const input = useRef<HTMLInputElement>(null)
  const tags = splitTags(value)
  const root = useWorkspace(state => state.root)
  const [focused, setFocused] = useState(false)
  const [dismissed, setDismissed] = useState(false)
  const [indexFailed, setIndexFailed] = useState(false)
  const [options, setOptions] = useState<string[]>([])
  const [cursor, setCursor] = useState(-1)
  useEffect(() => {
    if (!focused || !root) return
    setIndexFailed(false)
    setOptions([])
    let stale = false
    void indexNotes(root).then(({ notes }) => {
      if (!stale) setOptions([...new Set(notes.flatMap(note => note.tags))].sort((a, b) => a.localeCompare(b)))
    }).catch(() => { if (!stale) setIndexFailed(true) })
    return () => { stale = true }
  }, [root, focused])
  const query = draft.trim().toLowerCase()
  const matches = focused && !dismissed && root ? options.filter(tag =>
    !tags.includes(tag) && tag.toLowerCase().includes(query)).slice(0, 6) : []

  useEffect(() => {
    if (cursor >= 0) document.getElementById("fm-option-" + cursor)?.scrollIntoView({ block: "nearest" })
  }, [cursor])

  function add(raw: string) {
    const next = [...new Set([...tags, ...splitTags(raw)])]
    if (next.length !== tags.length) change(next.join(", "))
    setDraft("")
    setDismissed(true)
    setCursor(-1)
  }

  function remove(index: number) {
    const remaining = tags.filter((_, i) => i !== index)
    change([...new Set([...remaining, ...splitTags(draft)])].join(", "))
    setDraft("")
    input.current?.focus()
  }

  return <>
    <div className="fm-chips" onClick={() => input.current?.focus()}>
      {tags.map((tag, i) => <span className="fm-chip" key={tag}>
        <span data-tip-overflow="" data-tip={tag}>{tag}</span>
        <button type="button" aria-label={t("delete") + " " + tag}
          onMouseDown={event => event.preventDefault()} onClick={() => remove(i)}><IconClose width={13} height={13} /></button>
      </span>)}
      <input id="fm-tags" ref={input} className="fm-tags" autoComplete="off" value={draft}
        aria-label={t("fmTags")} role="combobox" aria-autocomplete="list"
        aria-expanded={!!matches.length} aria-controls={matches.length ? "fm-options" : undefined}
        aria-activedescendant={matches[cursor] ? "fm-option-" + cursor : undefined}
        onFocus={() => { setFocused(true); setDismissed(false); setCursor(-1) }}
        onChange={event => { setDismissed(false); setDraft(event.currentTarget.value); setCursor(-1) }}
        onBlur={event => {
          setFocused(false)
          setIndexFailed(false)
    setOptions([])
          if (event.currentTarget.value.trim()) add(event.currentTarget.value)
        }}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing || event.keyCode === 229) return
          if (dismissed && event.key === "ArrowDown") {
            event.preventDefault()
            setDismissed(false)
            return
          }
          if (matches.length && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
            event.preventDefault()
            const step = event.key === "ArrowDown" ? 1 : -1
            setCursor(cursor < 0 && step < 0 ? matches.length - 1 : (cursor + step + matches.length) % matches.length)
          } else if (["Enter", ",", "，"].includes(event.key)) {
            event.preventDefault()
            add(event.key === "Enter" && matches[cursor] ? matches[cursor] : event.currentTarget.value)
          } else if (event.key === "Backspace" && !draft && tags.length && !event.repeat) {
            event.preventDefault()
            remove(tags.length - 1)
          } else if (event.key === "Escape") {
            event.stopPropagation()
            if (matches.length || indexFailed && !dismissed) { setDismissed(true); setCursor(-1) }
            else setDraft("")
          }
        }}
      />
    </div>
    {focused && root && indexFailed && !dismissed &&
      <div className="fm-options" role="status">{t("indexFailed")}</div>}
    {matches.length > 0 && <div id="fm-options" className="fm-options" role="listbox" aria-label={t("fmTags")}>
      {matches.map((name, i) => <button type="button" role="option" tabIndex={-1}
        id={"fm-option-" + i} key={name} data-tip-overflow="" data-tip={name} aria-selected={cursor === i}
        onMouseDown={event => event.preventDefault()} onClick={() => add(name)}>#{name}</button>)}
    </div>}
    <button className="fm-end" type="button" aria-label={t("fmTagsPlaceholder")}
      onMouseDown={event => event.preventDefault()}
      onClick={() => { add(draft); input.current?.focus() }}>
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M17 4v6a2 2 0 0 1-2 2H3m5-5-5 5 5 5" />
      </svg>
    </button>
  </>
}

function isCalendarDate(value: string) {
  if (!value) return true
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(value)
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(value)
}

export function FrontmatterBar() {
  const activeId = useWorkspace(state => state.activeId)
  const readOnly = useWorkspace(state => state.readOnlyMode)
  const text = useSyncExternalStore(documents.subscribe, () => documents.get(activeId)?.text ?? "", () => "")
  const picker = useRef<HTMLInputElement>(null)
  const parsed = useMemo(() => readFrontMatter(text), [text])
  const [draft, setDraft] = useState<{ key: keyof FrontMatterFields; value: string }>()
  if (!parsed || readOnly) return null

  function update(key: keyof FrontMatterFields, value: string) {
    const editor = editorBridge.current
    if (!editor?.view || editor.getDocument()?.id !== activeId || editor.view.state.readOnly) return
    const current = readFrontMatter(editor.view.state.doc.toString())
    if (current) applyFrontMatterFields(editor.view, { ...current, [key]: value })
  }

  return <form className="frontmatter-bar" aria-label={t("insertYamlFrontMatter")}
    onSubmit={event => { event.preventDefault(); editorBridge.current?.view?.focus() }}>
    {fields.map(({ key, label, icon }) => {
      return <div key={key} className={"fm-field fm-field-" + key}>
        <label htmlFor={"fm-" + key}>
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeLinecap="round"
            strokeLinejoin="round" strokeWidth="1.6" aria-hidden="true"><path d={icon} /></svg>
          <span className="fm-label">{t(label)}</span>
        </label>
        {key === "tags" ? <TagInput value={parsed.tags} change={value => update(key, value)} /> :
          <input id={"fm-" + key} className={"fm-" + key} type="text"
            aria-label={t(label)} autoComplete="off" value={draft?.key === key ? draft.value : parsed[key]}
            placeholder={key === "date" ? "YYYY-MM-DD" : t("fmTitlePlaceholder")}
            onChange={event => {
              const value = event.currentTarget.value
              setDraft({ key, value })
              if (!(event.nativeEvent as InputEvent).isComposing) update(key, value)
            }}
            onCompositionEnd={event => update(key, event.currentTarget.value)}
            onBlur={event => {
              if (key === "date") {
                const parts = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(event.target.value.trim())
                if (parts) {
                  const iso = [parts[1], parts[2].padStart(2, "0"), parts[3].padStart(2, "0")].join("-")
                  if (isCalendarDate(iso) && iso !== parsed.date) update("date", iso)
                }
              }
              setDraft(undefined)
            }}
          />}
        {key === "date" && <span className="fm-calendar">
          <input ref={picker} type="date" tabIndex={-1} aria-hidden="true"
            value={isCalendarDate(parsed.date) ? parsed.date : ""}
            onChange={event => { setDraft(undefined); update("date", event.currentTarget.value) }} />
          <button className="fm-end" type="button" aria-label={t("fmDate")}
            onClick={() => {
              const el = picker.current
              if (el?.showPicker) el.showPicker()
              else el?.click()
            }}>
            <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="4" width="14" height="13" rx="2" />
              <path d="M3 8h14M7 2v4m6-4v4M7 12h1m4 0h1" />
            </svg>
          </button>
        </span>}
      </div>
    })}
  </form>
}
