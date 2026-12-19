import { Select } from "./Select"
import { createPortal } from "react-dom"
import { FloatingMenu } from "./FloatingMenu"
import { DraftReview } from "./AiReview"
import { memo, useState, useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from "react"
import { applyAiText, editorSnapshot, sourceStatus, type AiSource } from "../ai/apply"
import { resolveContext } from "../ai/context"
import { savedConversation, useAiSession } from "../ai/session"
import { CONTEXT_CHAR_LIMIT, providerLabel, type AiContextMode, type AiMode, type AiPolishKind } from "../ai/types"
import { editorBridge } from "../editor/bridge"
import { enhanceMermaid } from "../editor/diagrams"
import { renderMarkdown } from "../export/markdown"
import { t } from "../i18n"
import { referenceText } from "../ai/references"
import { References, type Attachment } from "./References"
import { PanelResizer } from "./PanelResizer"
import { askDialog, activeReadOnly, useWorkspace } from "../store"
import { IconSettings, IconTrash } from "./icons"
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

async function copyText(text: string) {
  if (!text) return
  try {
    await navigator.clipboard.writeText(text)
    useWorkspace.getState().setToast(t("aiCopied"))
  } catch {
    useWorkspace.getState().setToast(t("aiCopyFailed"))
  }
}

const MarkdownBody = memo(function MarkdownBody({ source }: { source: string }) {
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
})

const tools = ["aiSummary", "aiTitles", "aiCheck", "aiOutline", "aiReferences", "aiTranslate"] as const
const toolIcons = {
  aiReferences: "M3 1h7l3 3v11H3zM9 1v4h4M5 8h6M5 11h4",
  aiTranslate: "M1 4h8M5 1v3M7 4Q6 10 1 12M3 6l4 5M8 15l3.5-9L15 15M9 12h5",
  aiSummary: "M2 3h12M2 8h12M2 13h7",
  aiTitles: "M3 5V3h10v2M8 3v10M5 13h6",
  aiCheck: "M2 4l1.5 1.5L6 2.5M8 4h6M2 11l1.5 1.5L6 9.5M8 11h6",
  aiOutline: "M2 3h12M3 6v7h3M3 8h3M9 8h5M9 13h5",
}

export function AiPanel({ width, maxWidth }: { width: number; maxWidth: number }) {
  const open = useWorkspace((state) => state.aiPanelOpen)
  const focusMode = useWorkspace((state) => state.focusMode)
  const activeId = useWorkspace((state) => state.activeId)
  const generation = useWorkspace((state) => state.docGen[activeId ?? ""] ?? 0)
  const readOnly = useWorkspace(activeReadOnly)
  const editorState = useSyncExternalStore(editorBridge.subscribe,
    () => editorBridge.current?.view?.state ?? null, () => null)
  const snapshot = useMemo(() => editorSnapshot(), [activeId, generation, editorState])
  const config = useAiSession((state) => state.config)
  const mode = useAiSession((state) => state.mode)
  const contextMode = useAiSession((state) => state.contextMode)
  const polishKind = useAiSession((state) => state.polishKind)
  const messages = useAiSession((state) => state.messages)
  const conversationId = useAiSession(state => state.conversationId)
  const [moreAnchor, setMoreAnchor] = useState<DOMRect | null>(null)
  const [away, setAway] = useState(false)
  const [slashIndex, setSlashIndex] = useState(0)
  const [referencesOpen, setReferencesOpen] = useState(false)
  const [referenceSearch, showSearch] = useState(0)
  const [attachments, setAttachments] = useState<Attachment[]>([])
  const [loadingNote, setLoadingNote] = useState(false)
  const workspaceRoot = useWorkspace(s => s.root)
  function clearReferences() {
    setReferencesOpen(false)
    setAttachments([])
    setLoadingNote(false)
  }
  useEffect(clearReferences, [mode, activeId, workspaceRoot])
  const [target, setTarget] = useState<string | null>(null)
  useEffect(() => { setTarget(null) }, [mode, activeId])
  const [toolMenu, setToolMenu] = useState<"all" | "filter" | null>(null)
  const composer = useRef<HTMLTextAreaElement>(null)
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
  const chatResult = useAiSession((state) => state.chatResult?.source?.id === activeId ? state.chatResult : undefined)
  const chapterAction = useRef<HTMLButtonElement>(null)
  const settingsAction = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLElement>(null)
  const thread = useRef<HTMLDivElement>(null)
  const follow = useRef(true)
  const provider =
    config.providers.find((item) => item.id === config.activeProviderId) ?? config.providers[0] ?? null

  useLayoutEffect(() => { follow.current = true; setAway(false) }, [open, mode, request])

  useLayoutEffect(() => {
    const node = thread.current
    if (node && mode === "chat" && follow.current) node.scrollTop = node.scrollHeight
  }, [open, mode, messages, draft, busy, error])

  useEffect(() => {
    if (!open || !chapter) return
    const action = chapterAction.current
    const target = action && !action.disabled ? action : settingsAction.current ?? panel.current
    target?.focus()
  }, [open, chapter])



  const modes: { id: AiMode; label: string }[] = [
    { id: "chat", label: t("aiChat") },
    { id: "write", label: t("aiWrite") },
    { id: "polish", label: t("aiPolish") },
  ]
  const contexts: { id: AiContextMode; label: string }[] = [
    { id: "selection", label: t("aiContextSelection") },
    { id: "paragraph", label: t("aiParagraph") },
    { id: "section", label: t("aiCurrentSection") },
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
  const visibleRequest = request?.mode === mode && (mode !== "chat" || request.source?.id === activeId) ? request : null
  const contextSnapshot = chapter ?? snapshot
  const liveContext = useMemo(() => resolveContext({ ...contextSnapshot, contextMode: mode === "polish" ? "selection" : contextMode }),
    [contextSnapshot, mode, contextMode])
  const attached = busy && visibleRequest ? visibleRequest.contextText : mode === "polish" ? contextSnapshot.selection : liveContext.text
  if (!open) return null
  const showDraft = Boolean(draft || complete) && Boolean(visibleRequest)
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
    if (!busy && liveContext.missingSelection) return t(selectedContext === "selection" ? "aiContextHintNeedSelection" : "aiSectionEmpty")
    if (mode === "polish" && contextSnapshot.selection.length > CONTEXT_CHAR_LIMIT) return t("aiSectionTooLong")
    const count = (busy && visibleRequest ? contextChars : liveContext.chars).toLocaleString()
    const cut = busy && visibleRequest ? truncated : liveContext.truncated
    if (selectedContext === "section" || selectedContext === "paragraph") {
      return contexts.find(item => item.id === selectedContext)?.label + " · " + count + (cut ? " …" : "")
    }
    return t(selectedContext === "selection"
      ? (cut ? "aiContextHintSelectionCut" : "aiContextHintSelection")
      : (cut ? "aiContextHintDocumentCut" : "aiContextHintDocument")).replace("{n}", count)
  })()

  const translating = target !== null && mode === "chat"
  const reviewed = useMemo(() => referenceText(attachments), [attachments])
  const blocked = referencesOpen
    ? busy || loadingNote || !input.trim() || !attachments.length || attachments.some(f=>!f.text.trim()) || reviewed.length > CONTEXT_CHAR_LIMIT
    : translating
    ? busy || !target.trim() || !liveContext.text.trim()
    : polishBlocked || liveContext.missingSelection || busy || (mode !== "polish" && !input.trim())
  const query = toolMenu === "filter" ? input.slice(1).trim().toLowerCase() : ""
  const actions = toolMenu && !busy && mode === "chat"
    ? tools.filter(key => t(key).toLowerCase().includes(query)) : []
  const selected = actions[slashIndex] ?? actions[0]
  function sendComposer() {
    if (blocked) return
    const session = useAiSession.getState()
    if (referencesOpen) {
      void session.send({ ...editorSnapshot(), reviewedReferences: reviewed })
      if (useAiSession.getState().busy) clearReferences()
      return
    }
    if (!translating) return void session.send(editorSnapshot())
    const prompt = "Detect the source language and translate the supplied text into " + target.trim() +
      ". Preserve Markdown structure, code, formulas and link destinations. Return only the translation."
    void session.send({ ...editorSnapshot(), prompt })
    if (useAiSession.getState().busy) setTarget(null)
  }

  function chooseTool(key: typeof tools[number]) {
    setToolMenu(null)
    const session = useAiSession.getState()
    setTarget(null)
    if (key !== "aiReferences") clearReferences()
    if (key === "aiTranslate") {
      if (toolMenu === "filter") session.setInput("")
      session.setContextMode(snapshot.selection.trim() ? "selection" : "document")
      setTarget("")
      composer.current?.focus()
      return
    }
    if (key === "aiReferences") {
      if (toolMenu === "filter") session.setInput("")
      setReferencesOpen(true)
      showSearch(i => i + 1)
      return
    }
    session.setMode("chat")
    session.setContextMode(snapshot.selection.trim() ? "selection" : "document")
    session.setInput(t(key))
    composer.current?.focus()
  }

  const conversation = conversationId === activeId ? messages : savedConversation(activeId ?? undefined)
  async function confirmClear() {
    setMoreAnchor(null)
    const choice = await askDialog({
      title: t("aiClearChat"), body: t("aiClearConfirm"),
      actions: [
        { id: "cancel", label: t("cancel"), tone: "ghost" },
        { id: "clear", label: t("aiClearChat"), tone: "danger" },
      ],
    })
    if (choice.action === "clear" && useWorkspace.getState().activeId === activeId) {
      useAiSession.getState().clearChat(activeId ?? undefined)
    }
  }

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
            <Select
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
            </Select>
            <TipButton
              aria-expanded={!!moreAnchor}
              aria-haspopup="menu"
              className="ai-panel-settings"
              onClick={(event) => setMoreAnchor(event.currentTarget.getBoundingClientRect())}
              placement="bottom"
              tip={t("aiMore")}
              tipEnabled={!moreAnchor}
            >
              <IconSettings />
            </TipButton>
            {moreAnchor && createPortal(
              <FloatingMenu anchor={moreAnchor} onClose={() => setMoreAnchor(null)}>
                <button
                  type="button"
                  onClick={() => {
                    setMoreAnchor(null)
                    useWorkspace.getState().setSettingsOpen(true, "ai")
                  }}
                >
                  {t("settingsAi")}
                </button>
                <button
                  className="danger"
                  disabled={busy || !conversation.length}
                  type="button"
                  onClick={() => void confirmClear()}
                >
                  {t("aiClearChat")}
                </button>
              </FloatingMenu>,
              document.body,
            )}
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

            {!referencesOpen && !chapter && mode !== "polish" ? (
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
            {!referencesOpen && !chapter ? <div className="ai-context-hint" role="status">{contextHint}</div> : null}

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

            {!referencesOpen && attached && <details className="ai-attached">
              <summary>{t("aiShowContext")}</summary>
              <pre>{attached}</pre>
            </details>}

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

            <div className="ai-thread" ref={thread} onScroll={event => {
              const node = event.currentTarget
              follow.current = node.scrollHeight - node.clientHeight - node.scrollTop <= 12
              setAway(!follow.current)
            }}>
              {mode === "chat"
                ? conversation.map((message, index) => (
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
              <div aria-hidden="true" />
            </div>

            {away && mode === "chat" && <button className="ghost" onClick={() => {
              if (thread.current) thread.current.scrollTop = thread.current.scrollHeight
              follow.current = true
              setAway(false)
            }}>{t("aiLatest")}</button>}

            {!busy && (showDraft || chatResult && mode === "chat" || canRetry || displayedError && visibleRequest) ? (
              <div className="ai-result-actions">
                {resultHint && (resultSource || showDraft && complete || mode === "chat" && chatResult) ? (
                  <p className="ai-context-hint is-warning" role="status">{resultHint}</p>
                ) : null}
                <div className="ai-apply-row">
                  {showDraft && mode !== "chat" && complete && visibleRequest?.source?.range && mode === "polish" ? (
                    <button className="ai-write-action" disabled={Boolean(resultHint) || !draft.trim()} onClick={() => applyDraft("replace")} type="button">
                      {t(resultSource?.chapter ? "aiReplaceSection" : "aiReplaceSelection")}
                    </button>
                  ) : null}
                  {showDraft && mode !== "chat" && complete && !resultSource?.chapter ? (
                    <button className="ai-write-action" disabled={Boolean(resultHint) || !draft.trim()} onClick={() => applyDraft("insert")} type="button">{t("aiInsertCaptured")}</button>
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
              {selected && <div id="ai-commands" className="ai-slash-actions" role="listbox" aria-label={t("aiTools")}>
                {actions.map((key, index) => <button id={key} key={key} type="button" role="option"
                  tabIndex={-1} aria-selected={key === selected}
                  onMouseDown={event => event.preventDefault()} onMouseMove={() => setSlashIndex(index)}
                  onClick={() => chooseTool(key)}>
                  <svg aria-hidden="true" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor"
                    strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"><path d={toolIcons[key]} /></svg>
                  <strong>{t(key)}</strong><small>{t(`${key}Hint` as const)}</small>
                </button>)}
              </div>}
              {referencesOpen && <References key={activeId} searchRequest={referenceSearch} items={attachments} change={setAttachments}
                pending={loadingNote} setPending={setLoadingNote} cancel={clearReferences}
                focusComposer={()=>composer.current?.focus()} />}
              {translating && <button type="button" className="translation-tag"
                aria-label={t("cancel") + " · " + t("aiTranslate")}
                onClick={() => { setTarget(null); composer.current?.focus() }}>
                {t("aiTranslate")} <span aria-hidden="true">×</span>
              </button>}
              <textarea ref={composer}
                aria-label={t("aiInstruction")}
                aria-controls={selected ? "ai-commands" : undefined}
                aria-activedescendant={selected}
                aria-autocomplete="list"
                onBlur={() => setToolMenu(null)}
                onChange={(event) => {
                  if (translating) return setTarget(event.target.value)
                  setSlashIndex(0)
                  setToolMenu(!referencesOpen && event.target.value.startsWith("/") && !event.target.value.includes("\n") ? "filter" : null)
                  useAiSession.getState().setInput(event.target.value)
                }}
                onKeyDown={(event) => {
                  if (event.nativeEvent.isComposing || event.keyCode === 229) return
                  if (referencesOpen && !selected && event.key === "Escape") { event.preventDefault(); clearReferences(); return }
                  if (translating && !selected && (event.key === "Escape" || (event.key === "Backspace" && !target))) {
                    event.preventDefault()
                    setTarget(null)
                    return
                  }
                  if (selected && !event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey) {
                    if (event.key === "Escape") {
                      event.preventDefault()
                      setToolMenu(null)
                      return
                    }
                    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                      event.preventDefault()
                      const next = (actions.indexOf(selected) + (event.key === "ArrowDown" ? 1 : -1) + actions.length) % actions.length
                      setSlashIndex(next)
                      document.getElementById(actions[next])?.scrollIntoView?.({ block: "nearest" })
                      return
                    }
                    if (event.key === "Enter") {
                      event.preventDefault()
                      return chooseTool(selected)
                    }
                  }
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault()
                    sendComposer()
                  }
                }}
                placeholder={
                  translating ? t("aiTranslateHint") : mode === "write" ? t("aiWritePlaceholder") : mode === "polish" ? t("aiPolishPlaceholder") : t("aiInputPlaceholder")
                }
                rows={3}
                value={translating ? target : input}
              />
              <div className="ai-composer-actions">
                {!chapter && mode === "chat" && <div className="ai-tools">
                  <button type="button" className="ai-tool-trigger" disabled={busy} aria-expanded={!!selected}
                    aria-controls={selected ? "ai-commands" : undefined}
                    onMouseDown={event => event.preventDefault()}
                    onClick={() => {
                      setSlashIndex(0)
                      setToolMenu(selected ? null : "all")
                      composer.current?.focus()
                    }}>
                    <kbd aria-hidden="true">/</kbd><span>{t("aiTools")}</span>
                    <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
                      <path d="m4 10 4-4 4 4" fill="none" stroke="currentColor" strokeWidth="1.5" />
                    </svg>
                  </button>
                </div>}
                <TipButton className="ai-clear-input" tip={t("aiClearInput")} disabled={translating ? !target : !input}
                  onClick={() => {
                    if (translating) setTarget("")
                    else useAiSession.getState().setInput("")
                    composer.current?.focus()
                  }}>
                  <IconTrash width={14} height={14} /><span>{t("aiClear")}</span>
                </TipButton>
                <TipButton className={busy ? "ghost" : "primary"} tip={t(busy ? "aiStop" : "aiSend")}
                  disabled={busy ? stopping : blocked}
                  onClick={() => {
                    if (busy) void useAiSession.getState().stop()
                    else sendComposer()
                  }}>
                  <span>{t(busy ? "aiStop" : "aiSend")}</span>
                  <svg aria-hidden="true" width="15" height="15" viewBox="0 0 16 16">
                    {busy ? <rect x="3" y="3" width="10" height="10" rx="2" fill="currentColor" /> :
                      <path d="M8 14V2m-5 5 5-5 5 5" stroke="currentColor" fill="none" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />}
                  </svg>
                </TipButton>
              </div>
            </div>
          </>
        )}
      </aside>
    </>
  )
}
