import { useEffect, useMemo, useRef } from "react"
import { applyAiText, type AiTextRange } from "../ai/apply"
import { resolveContext } from "../ai/context"
import { useAiSession } from "../ai/session"
import { providerLabel, type AiContextMode, type AiMode, type AiPolishKind } from "../ai/types"
import { documents } from "../docs"
import { editorBridge } from "../editor/bridge"
import { enhanceMermaid } from "../editor/diagrams"
import { renderMarkdown } from "../export/markdown"
import { t } from "../i18n"
import { setAiPanelWidth, toggleAiPanel } from "../prefs"
import { useWorkspace } from "../store"
import { IconSettings } from "./icons"
import { TipButton } from "./Tip"

function selectionText(): string {
  const view = editorBridge.current?.view
  if (!view) return ""
  const selection = view.state.selection.main
  if (selection.empty) return ""
  return view.state.doc.sliceString(selection.from, selection.to)
}

function documentText(): string {
  const id = useWorkspace.getState().activeId
  return documents.get(id)?.text ?? editorBridge.current?.view?.state.doc.toString() ?? ""
}

function cursorPos(): number {
  const view = editorBridge.current?.view
  if (!view) return 0
  return view.state.selection.main.head
}

function selectionRange(): AiTextRange | undefined {
  const view = editorBridge.current?.view
  if (!view) return undefined
  const selection = view.state.selection.main
  if (selection.empty) return undefined
  return { from: selection.from, to: selection.to }
}

function editorSnapshot() {
  return {
    selection: selectionText(),
    document: documentText(),
    cursor: cursorPos(),
    range: selectionRange(),
  }
}

function applyDraft(preferReplace: boolean) {
  const draft = useAiSession.getState().draft
  const range = preferReplace ? useAiSession.getState().lastPayload?.range : undefined
  const applied = applyAiText(draft, preferReplace, range)
  if (applied === "replace") useWorkspace.getState().setToast(t("aiAppliedReplace"))
  else if (applied === "insert") useWorkspace.getState().setToast(t("aiAppliedInsert"))
  if (applied !== "none") useAiSession.getState().clearDraft()
}

async function copyText(text: string) {
  if (!text) return
  try {
    await navigator.clipboard.writeText(text)
    useWorkspace.getState().setToast(t("aiCopied"))
  } catch {
    /* Clipboard may be unavailable in some hosts. */
  }
}

function MarkdownBody({ source }: { source: string }) {
  const inlineMath = useWorkspace((state) => state.inlineMath)
  const blockMath = useWorkspace((state) => state.blockMath)
  const mermaidDiagrams = useWorkspace((state) => state.mermaidDiagrams)
  const html = useMemo(
    () => renderMarkdown(source, { inlineMath, blockMath, mermaidDiagrams }),
    [source, inlineMath, blockMath, mermaidDiagrams],
  )
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (ref.current) enhanceMermaid(ref.current)
  }, [html])
  return <div className="ai-md" ref={ref} dangerouslySetInnerHTML={{ __html: html }} />
}

export function AiPanel() {
  const open = useWorkspace((state) => state.aiPanelOpen)
  const width = useWorkspace((state) => state.aiPanelWidth)
  const focusMode = useWorkspace((state) => state.focusMode)
  const config = useAiSession((state) => state.config)
  const mode = useAiSession((state) => state.mode)
  const contextMode = useAiSession((state) => state.contextMode)
  const polishKind = useAiSession((state) => state.polishKind)
  const messages = useAiSession((state) => state.messages)
  const draft = useAiSession((state) => state.draft)
  const input = useAiSession((state) => state.input)
  const busy = useAiSession((state) => state.busy)
  const error = useAiSession((state) => state.error)
  const truncated = useAiSession((state) => state.truncated)
  const contextChars = useAiSession((state) => state.contextChars)
  const lastPayload = useAiSession((state) => state.lastPayload)
  const dragging = useRef(false)
  const threadEnd = useRef<HTMLDivElement>(null)
  const provider =
    config.providers.find((item) => item.id === config.activeProviderId) ?? config.providers[0] ?? null

  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      if (!dragging.current) return
      const next = window.innerWidth - event.clientX
      setAiPanelWidth(next)
    }
    const onUp = () => {
      dragging.current = false
      document.body.classList.remove("is-resizing", "is-resizing-ai")
    }
    window.addEventListener("pointermove", onMove)
    window.addEventListener("pointerup", onUp)
    return () => {
      window.removeEventListener("pointermove", onMove)
      window.removeEventListener("pointerup", onUp)
    }
  }, [])

  useEffect(() => {
    if (!open) return
    threadEnd.current?.scrollIntoView({ block: "end" })
  }, [open, messages, draft, busy, error])

  if (!open) return null

  const modes: { id: AiMode; label: string }[] = [
    { id: "chat", label: t("aiChat") },
    { id: "write", label: t("aiWrite") },
    { id: "polish", label: t("aiPolish") },
  ]
  const contexts: { id: AiContextMode; label: string }[] = [
    { id: "selection", label: t("aiContextSelection") },
    { id: "document", label: t("aiContextDocument") },
    { id: "none", label: t("aiContextNone") },
  ]
  const polishKinds: { id: AiPolishKind; label: string }[] = [
    { id: "polish", label: t("aiPolishDefault") },
    { id: "concise", label: t("aiPolishConcise") },
    { id: "formal", label: t("aiPolishFormal") },
    { id: "expand", label: t("aiPolishExpand") },
    { id: "fix", label: t("aiPolishFix") },
  ]

  const empty = !config.providers.length
  const snapshot = editorSnapshot()
  const liveContext = resolveContext({
    contextMode,
    selection: snapshot.selection,
    document: snapshot.document,
    cursor: snapshot.cursor,
  })
  const showDraft = Boolean(draft) && (mode !== "chat" || busy)
  const canRetry = Boolean(lastPayload) && !busy

  const contextHint = (() => {
    if (contextMode === "none") return t("aiContextHintNone")
    if (liveContext.missingSelection) return t("aiContextHintNeedSelection")
    const count = (busy || draft || truncated ? contextChars || liveContext.chars : liveContext.chars).toLocaleString()
    const cut = truncated || liveContext.truncated
    if (contextMode === "selection") {
      return (cut ? t("aiContextHintSelectionCut") : t("aiContextHintSelection")).replace("{n}", count)
    }
    return (cut ? t("aiContextHintDocumentCut") : t("aiContextHintDocument")).replace("{n}", count)
  })()

  return (
    <>
      <div
        className="ai-panel-resizer"
        onPointerDown={(event) => {
          event.preventDefault()
          dragging.current = true
          document.body.classList.add("is-resizing", "is-resizing-ai")
        }}
      />
      <aside className={focusMode ? "ai-panel is-focus" : "ai-panel"} style={{ width }}>
        <header className="ai-panel-header">
          <div className="ai-panel-header-left">
            <select
              aria-label={t("aiActiveProvider")}
              className="ai-provider-select"
              disabled={!config.providers.length}
              onChange={(event) => void useAiSession.getState().setActiveProvider(event.target.value)}
              value={provider?.id ?? ""}
            >
              {!config.providers.length ? <option value="">{t("aiNoProvider")}</option> : null}
              {config.providers.map((item) => (
                <option key={item.id} value={item.id}>
                  {providerLabel(item)}
                </option>
              ))}
            </select>
            <TipButton
              className="ai-panel-settings"
              onClick={() => useWorkspace.getState().setSettingsOpen(true, "ai")}
              placement="bottom"
              tip={t("settingsAi")}
            >
              <IconSettings />
            </TipButton>
          </div>
          <TipButton className="ai-panel-close" onClick={() => toggleAiPanel()} placement="bottom" tip={t("close")}>
            ×
          </TipButton>
        </header>

        {empty ? (
          <div className="ai-empty">
            <h3>{t("aiEmptyTitle")}</h3>
            <p>{t("aiEmptyBody")}</p>
            <button
              className="primary"
              onClick={() => useWorkspace.getState().setSettingsOpen(true, "ai")}
              type="button"
            >
              {t("aiOpenSettings")}
            </button>
          </div>
        ) : (
          <>
            <div className="ai-mode-row">
              {modes.map((item) => (
                <button
                  className={mode === item.id ? "is-on" : undefined}
                  key={item.id}
                  onClick={() => useAiSession.getState().setMode(item.id)}
                  type="button"
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="ai-chip-row">
              {contexts.map((item) => (
                <button
                  className={contextMode === item.id ? "is-on" : undefined}
                  key={item.id}
                  onClick={() => useAiSession.getState().setContextMode(item.id)}
                  type="button"
                >
                  {item.label}
                </button>
              ))}
            </div>
            <div className="ai-context-hint">{contextHint}</div>

            {mode === "polish" ? (
              <div className="ai-chip-row">
                {polishKinds.map((item) => (
                  <button
                    className={polishKind === item.id ? "is-on" : undefined}
                    key={item.id}
                    onClick={() => {
                      const snap = editorSnapshot()
                      void useAiSession.getState().runPolish(item.id, snap.selection, snap.document, snap.cursor, snap.range)
                    }}
                    type="button"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            ) : null}

            {mode === "write" ? (
              <div className="ai-chip-row">
                <button
                  disabled={busy}
                  onClick={() => void useAiSession.getState().continueWriting(editorSnapshot())}
                  type="button"
                >
                  {t("aiContinue")}
                </button>
              </div>
            ) : null}

            <div className="ai-thread">
              {mode === "chat"
                ? messages.map((message, index) => (
                    <div className={message.role === "user" ? "ai-msg is-user" : "ai-msg"} key={`${message.role}-${index}`}>
                      {message.role === "assistant" ? <MarkdownBody source={message.content} /> : <pre>{message.content}</pre>}
                    </div>
                  ))
                : null}
              {showDraft ? (
                <div className="ai-msg is-draft">
                  <div className="ai-draft-label">{busy ? t("aiStreaming") : t("aiDraft")}</div>
                  {mode === "chat" ? <pre>{draft}</pre> : <MarkdownBody source={draft} />}
                </div>
              ) : null}
              {busy && !draft ? <div className="ai-busy"><span className="ai-busy-dots" />{t("aiThinking")}</div> : null}
              {error ? (
                <div className="ai-error">{error === "no-provider" ? t("aiNoProvider") : error}</div>
              ) : null}
              <div ref={threadEnd} />
            </div>

            {draft && mode !== "chat" && !busy ? (
              <div className="ai-apply-row">
                <button onClick={() => applyDraft(true)} type="button">
                  {t("aiReplaceSelection")}
                </button>
                <button onClick={() => applyDraft(false)} type="button">
                  {t("aiInsert")}
                </button>
                <button onClick={() => void copyText(draft)} type="button">
                  {t("aiCopy")}
                </button>
                <button onClick={() => useAiSession.getState().clearDraft()} type="button">
                  {t("aiDismissDraft")}
                </button>
                {canRetry ? (
                  <button onClick={() => void useAiSession.getState().retry()} type="button">
                    {t("aiRetry")}
                  </button>
                ) : null}
              </div>
            ) : null}
            {mode === "chat" && !busy && messages.some((message) => message.role === "assistant") ? (
              <div className="ai-apply-row">
                <button
                  onClick={() => {
                    const last = [...messages].reverse().find((message) => message.role === "assistant")
                    if (!last) return
                    const applied = applyAiText(last.content, true, useAiSession.getState().lastPayload?.range)
                    if (applied === "replace") useWorkspace.getState().setToast(t("aiAppliedReplace"))
                    else if (applied === "insert") useWorkspace.getState().setToast(t("aiAppliedInsert"))
                  }}
                  type="button"
                >
                  {t("aiInsertLast")}
                </button>
                <button
                  onClick={() => {
                    const last = [...messages].reverse().find((message) => message.role === "assistant")
                    if (last) void copyText(last.content)
                  }}
                  type="button"
                >
                  {t("aiCopy")}
                </button>
                {canRetry ? (
                  <button onClick={() => void useAiSession.getState().retry()} type="button">
                    {t("aiRetry")}
                  </button>
                ) : null}
              </div>
            ) : null}

            <div className="ai-composer">
              <textarea
                onChange={(event) => useAiSession.getState().setInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault()
                    void useAiSession.getState().send(editorSnapshot())
                  }
                }}
                placeholder={
                  mode === "write" ? t("aiWritePlaceholder") : mode === "polish" ? t("aiPolishPlaceholder") : t("aiInputPlaceholder")
                }
                rows={3}
                value={input}
              />
              <div className="ai-composer-actions">
                <button onClick={() => useAiSession.getState().clearChat()} type="button">
                  {t("aiClear")}
                </button>
                {busy ? (
                  <button className="primary" onClick={() => void useAiSession.getState().stop()} type="button">
                    {t("aiStop")}
                  </button>
                ) : (
                  <button
                    className="primary"
                    onClick={() => void useAiSession.getState().send(editorSnapshot())}
                    type="button"
                  >
                    {t("aiSend")}
                  </button>
                )}
              </div>
            </div>
          </>
        )}
      </aside>
    </>
  )
}
