import { useMemo, useState } from "react"
import { compareDraft } from "./diff"
import { useAiSession } from "./session"
import { t } from "../../shared/i18n"

export function DraftReview({ draft, original, busy }: { draft: string; original?: string; busy: boolean }) {
  const [tab, setTab] = useState<"compare" | "diff" | "edit">("compare")
  const complete = useAiSession(state => state.draftComplete)
  const changes = useMemo(() => tab === "diff" && complete && original !== undefined
    ? compareDraft(original, draft) : [], [tab, complete, original, draft])
  const update = (text: string) => useAiSession.setState({ draft: text })
  return <div className="ai-msg is-draft ai-review">
    {complete && <div className="ai-review-tabs">
      <button aria-pressed={tab === "compare"} onClick={() => setTab("compare")}>{t(original === undefined ? "aiSuggestion" : "aiCompare")}</button>
      {original !== undefined && <button aria-pressed={tab === "diff"} onClick={() => setTab("diff")}>{t("aiChanges")}</button>}
      <button aria-pressed={tab === "edit"} onClick={() => setTab("edit")}>{t("aiEditDraft")}</button>
    </div>}
    {complete && tab === "edit"
      ? <textarea aria-label={t("aiEditDraft")} value={draft} onChange={e => update(e.target.value)} />
      : changes.length ? <pre>{changes.map(({ before, after }, index) => before === after ? before :
        <span key={index}><del>{before}</del><ins>{after}</ins><button onClick={() =>
          update(changes.map((part, i) => i === index ? part.before : part.after).join(""))}>{t("aiRestore")}</button></span>)}</pre>
      : <>
        {original !== undefined && <section aria-label={t("aiOriginal")}>
          <h3>{t("aiOriginal")}</h3><pre tabIndex={0}>{original}</pre>
        </section>}
        <section aria-label={t("aiSuggestion")}>
          <h3>{busy ? t("aiStreaming") : t("aiSuggestion")}</h3><pre tabIndex={0}>{draft}</pre>
        </section>
      </>}
  </div>
}
