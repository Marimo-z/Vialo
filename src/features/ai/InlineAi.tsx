import { IconClose } from "../../shared/ui/icons"
import { useEffect, useMemo, useState } from "react"
import { resolveContext } from "./context"
import { applyAiText, editorSnapshot, sourceStatus, type AiSnapshot } from "./apply"
import { useAiSession } from "./session"
import { CONTEXT_CHAR_LIMIT } from "./types"
import { editorBridge } from "../editor/bridge"
import { t } from "../../shared/i18n"
import { setAiPanelOpen } from "../settings/prefs"
import { useWorkspace } from "../workspace/store"

type Target = { snapshot: AiSnapshot; left: number; top: number }

export function InlineAi() {
  const [target, setTarget] = useState<Target | null>(null)
  useEffect(() => {
    function open() {
      const session = useAiSession.getState()
      const view = editorBridge.current?.view
      if (!view || view.composing || view.state.readOnly) return
      if (!session.config.providers.length || session.busy || session.draft || session.chapter) {
        setAiPanelOpen(true)
        return
      }
      const snapshot = editorSnapshot()
      if (!snapshot.source) return
      const point = view.coordsAtPos(view.state.selection.main.head)
      if (!point) return
      setTarget({ snapshot, left: Math.max(10, Math.min(point.left, innerWidth - 390)),
        top: Math.max(10, Math.min(point.bottom + 6, innerHeight - 300)) })
    }
    window.addEventListener("vialo-inline-ai", open)
    return () => window.removeEventListener("vialo-inline-ai", open)
  }, [])
  return target && <InlinePrompt target={target} close={() => setTarget(null)} />
}

function InlinePrompt({ target, close }: { target: Target; close: () => void }) {
  const { snapshot, left, top } = target
  const [prompt, setPrompt] = useState("")
  const [sent, setSent] = useState(false)
  const session = useAiSession()
  const activeId = useWorkspace(state => state.activeId)
  useEffect(() => {
    if (activeId !== snapshot.source?.id) close()
  }, [activeId, snapshot, close])
  const owns = sent && session.request?.source === snapshot.source
  const replace = Boolean(snapshot.selection.trim())
  const paragraph = useMemo(() => resolveContext({ ...snapshot, contextMode: "paragraph" }), [snapshot])
  const contextMode = replace ? "selection" : paragraph.missingSelection ? "none" : "paragraph"
  const complete = owns && session.draftComplete && !session.busy
  const tooLong = snapshot.selection.length > CONTEXT_CHAR_LIMIT
  const ready = sourceStatus(snapshot.source) === "ready"

  function dismiss() {
    if (owns && (session.draft || session.busy)) setAiPanelOpen(true)
    close()
    editorBridge.current?.view?.focus()
  }
  function send() {
    if (!ready || session.busy || tooLong || !prompt.trim() || (!owns && session.draft)) return
    useAiSession.setState({ mode: replace ? "polish" : "write", polishKind: "polish",
      chapter: null, contextMode })
    setSent(true)
    void session.send({ ...snapshot, prompt })
  }
  function accept() {
    if (!complete || !applyAiText(session.draft, replace ? "replace" : "insert", snapshot.source)) {
      useWorkspace.getState().setToast(t("aiSourceUnavailable"))
      return
    }
    session.clearDraft()
    close()
  }

  return <div className="ai-inline" role="dialog" aria-label={t("aiInline")} style={{ left, top }}
    onKeyDown={event => {
      if (event.nativeEvent.isComposing || event.keyCode === 229) return
      if (event.key === "Escape") dismiss()
      if (event.target instanceof HTMLTextAreaElement && event.key === "Enter" && !event.shiftKey) {
        event.preventDefault()
        send()
      }
      if (event.target instanceof HTMLTextAreaElement && event.key === "Tab" && !event.shiftKey && complete && ready) {
        event.preventDefault()
        accept()
      }
    }}>
    <header className="ai-inline-header">
      <strong>{t("aiInline")}</strong>
      <span>{t(replace ? "aiContextSelection" : contextMode === "none" ? "aiContextNone" : "aiParagraph")}</span>
      <button type="button" onClick={dismiss} data-tip={t("close")} aria-label={t("close")}><IconClose width={15} height={15} /></button>
    </header>
    <div className="ai-inline-body">
      {!sent && contextMode !== "none" && <details><summary>{t("aiShowContext")}</summary><pre>{replace ? snapshot.selection : paragraph.text}</pre></details>}
      <textarea autoFocus aria-label={t("aiInstruction")} value={prompt} rows={2}
        placeholder={t("aiInstruction")} onChange={event => setPrompt(event.target.value)} />
      {(tooLong || !ready || (sent && session.error)) && <div role="alert">{tooLong ? t("aiSectionTooLong") : !ready ? t("aiSourceUnavailable") : session.error}</div>}
      {owns && <pre>{session.draft || (session.busy ? t("aiThinking") : "")}</pre>}
    </div>
    <div className="ai-inline-actions">
      {session.busy ? owns && <button onClick={() => void session.stop()}>{t("aiStop")}</button> :
        <button className={complete ? "ghost" : "primary"} disabled={!ready || tooLong || !prompt.trim()} onClick={send}>{t("aiSend")}<kbd aria-hidden="true">↵</kbd></button>}
      {complete && <button className="primary" disabled={!ready} onClick={accept}>
        {t(replace ? "aiReplaceSelection" : "aiInsertCaptured")}<kbd>Tab</kbd>
      </button>}
    </div>
  </div>
}
