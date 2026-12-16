import { useEffect, useMemo, useRef, useSyncExternalStore } from "react"
import { applyAiText, editorSnapshot, sourceStatus, type AiSource } from "../ai/apply"
import { resolveContext } from "../ai/context"
import { useAiSession } from "../ai/session"
import { CONTEXT_CHAR_LIMIT, providerLabel, type AiContextMode, type AiMode, type AiPolishKind } from "../ai/types"
import { editorBridge } from "../editor/bridge"
import { enhanceMermaid } from "../editor/diagrams"
import { renderMarkdown } from "../export/markdown"
import { t } from "../i18n"
import { PanelResizer } from "./PanelResizer"
import { useWorkspace } from "../store"
import { IconAiConfig } from "./icons"
import { TipButton } from "./Tip"

function sourceHint(source: AiSource | undefined) {
  switch (sourceStatus(source)) {
    case "ready": return null
    case "other": return t("aiSwitchToSource")
    case "readonly": return t("aiReadOnlyTarget")
    case "stale": return t("aiSourceUnavailable")
  }
}

function writeResult(content: string, action: "replace" | "insert", source?: AiSource) {
  if (!applyAiText(content, action, source)) {
    useWorkspace.getState().setToast(sourceHint(source) ?? t("aiSourceUnavailable"))
    return false
  }
  useWorkspace.getState().setToast(t(action === "insert" ? "aiAppliedInsert"
    : source?.chapter ? "aiSectionReplaced" : "aiAppliedReplace"))
  return true
}

function DraftReview({ draft, original, busy }: { draft: string; original?: string; busy: boolean }) {
  return (
    <div className="ai-msg is-draft ai-review">
      {original !== undefined ? <section aria-label={t("aiOriginal")}>
        <h3>{t("aiOriginal")}</h3>
        <pre tabIndex={0}>{original}</pre>
      </section> : null}
      <section aria-label={t("aiSuggestion")}>
        <h3>{busy ? t("aiStreaming") : t("aiSuggestion")}</h3>
        <pre tabIndex={0}>{draft}</pre>
      </section>
    </div>
  )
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

export function AiPanel({ width, maxWidth }: { width: number; maxWidth: number }) {
  const open = useWorkspace((state) => state.aiPanelOpen)
  const focusMode = useWorkspace((state) => state.focusMode)
  const activeId = useWorkspace((state) => state.activeId)
  const generation = useWorkspace((state) => state.docGen[activeId ?? ""] ?? 0)
  const readOnly = useWorkspace((state) => state.readOnlyMode)
  const editorState = useSyncExternalStore(editorBridge.subscribe,
    () => editorBridge.current?.view?.state ?? null, () => null)
  const snapshot = useMemo(() => editorSnapshot(), [activeId, generation, editorState])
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
  const request = useAiSession((state) => state.request)
  const chapter = useAiSession((state) => state.chapter)
  const complete = useAiSession((state) => state.draftComplete)
  const stopping = useAiSession((state) => state.stopping)
  const chatResult = useAiSession((state) => state.chatResult)
  const chapterAction = useRef<HTMLButtonElement>(null)
  const settingsAction = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLElement>(null)
  const threadEnd = useRef<HTMLDivElement>(null)
  const provider =
    config.providers.find((item) => item.id === config.activeProviderId) ?? config.providers[0] ?? null

  useEffect(() => {
    if (open && mode === "chat") threadEnd.current?.scrollIntoView?.({ block: "end" })
  }, [open, mode, messages, draft, busy, error])

  useEffect(() => {
    if (!open || !chapter) return
    const action = chapterAction.current
    const target = action && !action.disabled ? action : settingsAction.current ?? panel.current
    target?.focus()
  }, [open, chapter])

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
  const visibleRequest = request?.mode === mode ? request : null
  const contextSnapshot = chapter ?? snapshot
  const liveContext = resolveContext({ ...contextSnapshot, contextMode: mode === "polish" ? "selection" : contextMode })
  const showDraft = Boolean(draft) && Boolean(visibleRequest)
  const resultSource = mode === "chat" ? chatResult?.source : visibleRequest?.source
  const resultHint = sourceHint(resultSource)
  const retryStatus = sourceStatus(visibleRequest?.source)
  const canRetry = Boolean(visibleRequest) && !busy &&
    (!visibleRequest?.source || retryStatus === "ready" || (mode !== "polish" && retryStatus === "readonly"))
  const chapterHint = chapter ? sourceHint(chapter.source) : null
  const polishBlocked = mode === "polish" && (
    readOnly || !contextSnapshot.selection.trim() || contextSnapshot.selection.length > CONTEXT_CHAR_LIMIT ||
    Boolean(chapterHint)
  )
  const displayedError = error

  const contextHint = (() => {
    if (chapter) return chapterHint ?? t("aiSectionRange")
      .replace("{from}", String(chapter.document.slice(0, chapter.source?.range?.from).split("\n").length))
      .replace("{to}", String(chapter.document.slice(0, chapter.source?.range?.to).split("\n").length))
      .replace("{n}", chapter.selection.length.toLocaleString())
    const selectedContext = busy && visibleRequest ? visibleRequest.contextMode : liveContext.mode
    if (selectedContext === "none") return t("aiContextHintNone")
    if (mode === "polish" && readOnly) return t("aiReadOnlyTarget")
    if (!busy && liveContext.missingSelection) return t("aiContextHintNeedSelection")
    if (mode === "polish" && contextSnapshot.selection.length > CONTEXT_CHAR_LIMIT) return t("aiSectionTooLong")
    const count = (busy && visibleRequest ? contextChars : liveContext.chars).toLocaleString()
    const cut = busy && visibleRequest ? truncated : liveContext.truncated
    return t(selectedContext === "selection"
      ? (cut ? "aiContextHintSelectionCut" : "aiContextHintSelection")
      : (cut ? "aiContextHintDocumentCut" : "aiContextHintDocument")).replace("{n}", count)
  })()

  function applyDraft(action: "replace" | "insert") {
    const latest = useAiSession.getState()
    if (latest.busy || !latest.draftComplete || latest.request !== visibleRequest) return
    if (!writeResult(latest.draft, action, latest.request?.source)) return
    latest.clearDraft()
    if (latest.request?.source?.chapter) latest.clearChapter()
  }

  return (
    <>
      <PanelResizer panel="ai" width={width} max={maxWidth} />
      <aside id="ai-panel" ref={panel} tabIndex={-1} className={focusMode ? "ai-panel is-focus" : "ai-panel"} style={{ width }}>
        <header className="ai-panel-header">
          <div className="ai-panel-header-left">
            <select
              aria-label={t("aiActiveProvider")}
              className="ai-provider-select"
              disabled={busy || !config.providers.length}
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
              <IconAiConfig />
            </TipButton>
          </div>
        </header>

        {chapter ? (
          <div className="ai-chapter">
            <div>
              <span>{chapter.source?.chapter?.documentName}</span>
              <strong>{chapter.source?.chapter?.title}</strong>
            </div>
            <button disabled={busy} type="button" onClick={() => useAiSession.getState().clearChapter()}>{t("aiClearSection")}</button>
          </div>
        ) : null}
        {chapter ? <div className="ai-context-hint" role="status">{contextHint}</div> : null}

        {empty ? (
          <div className="ai-empty">
            <h3>{t("aiEmptyTitle")}</h3>
            <p>{t("aiEmptyBody")}</p>
            <button
              className="primary"
              ref={settingsAction}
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
                  disabled={busy}
                  aria-pressed={mode === item.id}
                  className={mode === item.id ? "is-on" : undefined}
                  key={item.id}
                  onClick={() => useAiSession.getState().setMode(item.id)}
                  type="button"
                >
                  {item.label}
                </button>
              ))}
            </div>

            {!chapter && mode !== "polish" ? (
              <div className="ai-chip-row">
                {contexts.map((item) => (
                  <button
                    className={contextMode === item.id ? "is-on" : undefined}
                    disabled={busy}
                    aria-pressed={contextMode === item.id}
                    key={item.id}
                    onClick={() => useAiSession.getState().setContextMode(item.id)}
                    type="button"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            ) : null}
            {!chapter ? <div className="ai-context-hint" role="status">{contextHint}</div> : null}

            {mode === "polish" ? (
              <div className="ai-chip-row">
                {polishKinds.map((item, index) => (
                  <button
                    className={polishKind === item.id ? "is-on" : undefined}
                    ref={index === 0 ? chapterAction : undefined}
                    disabled={busy || polishBlocked}
                    key={item.id}
                    onClick={() => void useAiSession.getState().runPolish(item.id, chapter ?? editorSnapshot())}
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
                <DraftReview
                  draft={draft}
                  original={visibleRequest?.mode === "polish" && visibleRequest.source?.range
                    ? visibleRequest.source.text.slice(visibleRequest.source.range.from, visibleRequest.source.range.to)
                    : undefined}
                  busy={busy && !stopping}
                />
              ) : null}
              {busy && !draft ? <div className="ai-busy"><span className="ai-busy-dots" />{t("aiThinking")}</div> : null}
              {displayedError ? (
                <div className="ai-error" role="alert">
                  <span>{displayedError === "no-provider" ? t("aiNoProvider") : displayedError}</span>
                </div>
              ) : null}
              <div ref={threadEnd} />
            </div>

            {!busy && (showDraft || chatResult && mode === "chat" || canRetry || displayedError && visibleRequest) ? (
              <div className="ai-result-actions">
                {resultHint && (resultSource || showDraft && complete || mode === "chat" && chatResult) ? (
                  <p className="ai-context-hint is-warning" role="status">{resultHint}</p>
                ) : null}
                <div className="ai-apply-row">
                  {showDraft && mode !== "chat" && complete && visibleRequest?.source?.range && mode === "polish" ? (
                    <button className="ai-write-action" disabled={Boolean(resultHint)} onClick={() => applyDraft("replace")} type="button">
                      {t(resultSource?.chapter ? "aiReplaceSection" : "aiReplaceSelection")}
                    </button>
                  ) : null}
                  {showDraft && mode !== "chat" && complete && !resultSource?.chapter ? (
                    <button className="ai-write-action" disabled={Boolean(resultHint)} onClick={() => applyDraft("insert")} type="button">{t("aiInsertCaptured")}</button>
                  ) : null}
                  {mode === "chat" && chatResult ? (
                    <button className="ai-write-action" disabled={Boolean(resultHint)} onClick={() => {
                      if (writeResult(chatResult.content, "insert", chatResult.source)) useAiSession.setState({ chatResult: undefined })
                    }} type="button">{t("aiInsertCaptured")}</button>
                  ) : null}
                  {showDraft || mode === "chat" && chatResult ? (
                    <button onClick={() => void copyText(showDraft ? draft : chatResult?.content ?? "")} type="button">{t("aiCopy")}</button>
                  ) : null}
                  {showDraft ? (
                    <button onClick={() => useAiSession.getState().clearDraft()} type="button">{t("aiDismissDraft")}</button>
                  ) : null}
                  {visibleRequest ? (
                    <button disabled={!canRetry} onClick={() => void useAiSession.getState().retry()} type="button">{t("aiRetry")}</button>
                  ) : null}
                </div>
              </div>
            ) : null}

            <div className="ai-composer">
              <textarea
                aria-label={t("aiInstruction")}
                disabled={busy}
                onChange={(event) => useAiSession.getState().setInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) {
                    event.preventDefault()
                    if (!polishBlocked) void useAiSession.getState().send(editorSnapshot())
                  }
                }}
                placeholder={
                  mode === "write" ? t("aiWritePlaceholder") : mode === "polish" ? t("aiPolishPlaceholder") : t("aiInputPlaceholder")
                }
                rows={3}
                value={input}
              />
              <div className="ai-composer-actions">
                <button className="ghost" disabled={busy} onClick={() => useAiSession.getState().clearChat()} type="button">
                  {t("aiClear")}
                </button>
                {busy ? (
                  <button className="ghost" disabled={stopping} onClick={() => void useAiSession.getState().stop()} type="button">
                    {t("aiStop")}
                  </button>
                ) : (
                  <button
                    className="primary"
                    disabled={polishBlocked}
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
