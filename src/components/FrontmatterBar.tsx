import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react"
import { documents } from "../docs"
import { editorBridge } from "../editor/bridge"
import { applyFrontMatterFields, readFrontMatter, type FrontMatterFields } from "../editor/frontmatter"
import { t } from "../i18n"
import { useWorkspace } from "../store"

export function FrontmatterBar() {
  const activeId = useWorkspace((state) => state.activeId)
  const readOnlyMode = useWorkspace((state) => state.readOnlyMode)
  const text = useSyncExternalStore(
    (listener) => documents.subscribe(listener),
    () => documents.get(activeId)?.text ?? "",
    () => "",
  )
  const parsed = useMemo(() => readFrontMatter(text), [text])
  const [title, setTitle] = useState("")
  const [tags, setTags] = useState("")
  const [date, setDate] = useState("")
  const editing = useRef(false)

  useEffect(() => {
    if (!parsed || editing.current) return
    setTitle(parsed.title)
    setTags(parsed.tags)
    setDate(parsed.date)
  }, [parsed])

  if (!parsed) return null

  function commit(next: FrontMatterFields) {
    const view = editorBridge.current?.view
    if (!view) return
    applyFrontMatterFields(view, next)
  }

  return (
    <form
      className={readOnlyMode ? "frontmatter-bar is-readonly" : "frontmatter-bar"}
      onSubmit={(event) => {
        event.preventDefault()
        if (readOnlyMode) return
        editing.current = false
        commit({ title, tags, date })
      }}
    >
      <label>
        {t("fmTitle")}
        <input
          className="fm-title"
          disabled={readOnlyMode}
          onBlur={() => {
            if (readOnlyMode) return
            editing.current = false
            commit({ title, tags, date })
          }}
          onChange={(event) => {
            if (readOnlyMode) return
            const next = event.target.value
            setTitle(next)
            commit({ title: next, tags, date })
          }}
          onFocus={() => {
            editing.current = true
          }}
          value={title}
        />
      </label>
      <label>
        {t("fmTags")}
        <input
          disabled={readOnlyMode}
          onBlur={() => {
            if (readOnlyMode) return
            editing.current = false
            commit({ title, tags, date })
          }}
          onChange={(event) => {
            if (readOnlyMode) return
            const next = event.target.value
            setTags(next)
            commit({ title, tags: next, date })
          }}
          onFocus={() => {
            editing.current = true
          }}
          placeholder={t("fmTagsPlaceholder")}
          value={tags}
        />
      </label>
      <label>
        {t("fmDate")}
        <input
          disabled={readOnlyMode}
          onBlur={() => {
            if (readOnlyMode) return
            editing.current = false
            commit({ title, tags, date })
          }}
          onChange={(event) => {
            if (readOnlyMode) return
            const next = event.target.value
            setDate(next)
            commit({ title, tags, date: next })
          }}
          onFocus={() => {
            editing.current = true
          }}
          value={date}
        />
      </label>
    </form>
  )
}
