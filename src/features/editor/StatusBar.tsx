import { EncodingMenu } from "./EncodingMenu"
import { isPlain, isViewer } from "../../shared/textFiles"
import { SpellingButton } from "./SpellingControls"
import { History } from "../history/History"
import { GUIDE_ID } from "../../app/guide"
import { useEffect, useMemo, useState, useSyncExternalStore } from "react"
import { documents } from "../../shared/docs"
import { editorBridge } from "./bridge"
import { countText } from "./words"
import { htmlLang, t } from "../../shared/i18n"
import { activeReadOnly, useWorkspace } from "../workspace/store"
import {
  cycleLineEnding,
  toggleAutoSave,
  toggleFocusMode,
  toggleReadOnlyMode,
  toggleSource,
  toggleSplitPreview,
  toggleTypewriterMode,
} from "../workspace/workspace"
import { IconTipButton, TipButton } from "../../shared/ui/Tip"

function IconSource() {
  return (
    <svg aria-hidden="true" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 16 16">
      <path d="M5.5 4.5 2.5 8l3 3.5" />
      <path d="M10.5 4.5 13.5 8l-3 3.5" />
    </svg>
  )
}

function IconSplit() {
  return (
    <svg aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 16 16">
      <rect x="1.25" y="2.5" width="5" height="11" rx="1" />
      <rect x="9.75" y="2.5" width="5" height="11" rx="1" />
    </svg>
  )
}

function IconFocus() {
  return (
    <svg aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 16 16">
      <circle cx="8" cy="8" r="5.2" />
      <circle cx="8" cy="8" r="1.7" fill="currentColor" stroke="none" />
    </svg>
  )
}

function IconTypewriter() {
  return (
    <svg aria-hidden="true" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 16 16">
      <path d="M3.5 11.5h9" />
      <path d="M5 11.5 6.2 4.5h3.6L11 11.5" />
      <path d="M6.6 8.5h2.8" />
    </svg>
  )
}

function IconReadOnly() {
  return (
    <svg aria-hidden="true" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 16 16">
      <path d="M3.5 7.2h9v6.3h-9z" />
      <path d="M5.4 7.2V5.6a2.6 2.6 0 0 1 5.2 0v1.6" />
    </svg>
  )
}

// Avoid scanning a long document on the input thread on every keystroke.
function useCounts(text: string) {
  const [result, setResult] = useState<{ text: string; counts: ReturnType<typeof countText> } | null>(null)
  const large = text.length >= 64000
  useEffect(() => {
    if (!large) return
    let worker: Worker | undefined
    const timer = window.setTimeout(() => {
      try {
        worker = new Worker(new URL("./words.worker.ts", import.meta.url), { type: "module" })
        worker.onmessage = event => { setResult({ text, counts: event.data }); worker?.terminate() }
        worker.onerror = () => { worker?.terminate(); setResult({ text, counts: countText(text) }) }
        worker.postMessage(text)
      } catch { setResult({ text, counts: countText(text) }) }
    }, 250)
    return () => { clearTimeout(timer); worker?.terminate() }
  }, [large, text])
  const instant = useMemo(() => large ? null : countText(text), [large, text])
  return instant ?? (result?.text === text ? result.counts : null)
}

export function StatusBar() {
  const activeId = useWorkspace((state) => state.activeId)
  const path = useWorkspace(state => {
    const tab = state.tabs.find(tab => tab.id === state.activeId)
    return tab?.path ?? tab?.recoveredFrom
  })
  const status = useWorkspace(state => state.status || (state.activeId && state.dirty[state.activeId] ? t("unsaved") : ""))
  const focusMode = useWorkspace((state) => state.focusMode)
  const typewriterMode = useWorkspace((state) => state.typewriterMode)
  const readOnlyMode = useWorkspace(activeReadOnly)
  const autoSave = useWorkspace((state) => state.autoSave)
  const sourceMode = useWorkspace((state) => state.tabs.find((tab) => tab.id === state.activeId)?.sourceMode ?? false)
  const splitPreview = useWorkspace((state) => state.splitPreview)
  const encoding = useWorkspace(state => state.tabs.find(tab => tab.id === state.activeId)?.encoding)
  const ending = useWorkspace((state) => state.tabs.find((tab) => tab.id === state.activeId)?.lineEnding ?? "lf")
  const text = useSyncExternalStore(
    (listener) => documents.subscribe(listener),
    () => documents.get(activeId)?.text ?? "",
    () => "",
  )
  const cursorLine = useSyncExternalStore(
    (listener) => documents.subscribe(listener),
    () => documents.get(activeId)?.cursorLine ?? 0,
    () => 0,
  )
  const cursorHead = useSyncExternalStore(
    (listener) => documents.subscribe(listener),
    () => documents.get(activeId)?.cursorHead ?? 0,
    () => 0,
  )
  const selection = useSyncExternalStore(editorBridge.subscribe, () => {
    const handle = editorBridge.current
    const range = handle?.view?.state.selection.main
    return range && !range.empty && handle?.getDocument()?.id === activeId ? range : null
  }, () => null)
  const counts = useCounts(isViewer(path) ? "" : selection ? text.slice(selection.from, selection.to) : text)
  const lang = htmlLang()
  const format = useMemo(() => new Intl.NumberFormat(lang), [lang])
  const cursorCol =
    activeId && cursorLine > 0
      ? cursorHead - (cursorHead <= 0 ? 0 : text.lastIndexOf("\n", cursorHead - 1) + 1) + 1
      : 0

  return (
    <footer className="statusbar">
      <div className="status-left">
        {activeId && !isPlain(path) && <IconTipButton aria-pressed={sourceMode && !splitPreview} className={sourceMode && !splitPreview ? "is-on" : undefined} onClick={toggleSource} tip={t("toggleSource")}>
          <IconSource />
        </IconTipButton>}
        {!isPlain(path) && <IconTipButton aria-pressed={splitPreview} className={splitPreview ? "is-on" : undefined} onClick={toggleSplitPreview} tip={t("splitPreview")}>
          <IconSplit />
        </IconTipButton>}
        <IconTipButton aria-pressed={focusMode} className={focusMode ? "is-on" : undefined} onClick={toggleFocusMode} tip={t("focusMode")}>
          <IconFocus />
        </IconTipButton>
        <IconTipButton aria-pressed={typewriterMode} className={typewriterMode ? "is-on" : undefined} onClick={toggleTypewriterMode} tip={t("typewriterMode")}>
          <IconTypewriter />
        </IconTipButton>
        <IconTipButton disabled={activeId === GUIDE_ID || isViewer(path)} aria-pressed={readOnlyMode} className={readOnlyMode ? "is-on" : undefined} onClick={toggleReadOnlyMode} tip={t("readOnlyMode")}>
          <IconReadOnly />
        </IconTipButton>
        {!isPlain(path) && <SpellingButton />}
        {status && activeId !== GUIDE_ID ? <span className="status-note" role="status" data-tip-overflow="" data-tip={status}>{status}</span> : null}
      </div>
      <div className="status-right">
        <div className="status-group">
          {activeId && activeId !== GUIDE_ID && !isViewer(path) && <History key={activeId} id={activeId} path={path} current={text} />}
          {!isViewer(path) && <TipButton className={autoSave ? "status-chip is-on" : "status-chip"} onClick={toggleAutoSave} tip={t("saveMode")}>
            {autoSave ? t("autoSave") : t("manualSave")}
          </TipButton>}
        </div>
        {activeId && <div className="status-group status-format">
          {isPlain(path) && <span className="status-meta status-type">{path?.split(".").pop()?.toUpperCase()} ·</span>}
          {activeId !== GUIDE_ID && <EncodingMenu key={activeId} encoding={encoding} readOnly={readOnlyMode} />}
          <TipButton className="status-chip status-ending" disabled={readOnlyMode} onClick={cycleLineEnding} tip={t("lineEnding")}>
            {ending === "crlf" ? "CRLF" : "LF"}
          </TipButton>
        </div>}
        {cursorLine > 0 ? (
          <span className="status-meta status-cursor" data-tip={t("cursorPosition")}>
            {cursorLine}:{cursorCol}
          </span>
        ) : null}
        {activeId && !isViewer(path) && <div className="status-group status-counts">
          {selection && <span className="status-meta">{t("aiContextSelection")}</span>}
          <span className="status-meta">
            <strong>{counts ? format.format(counts.words) : "…"}</strong> {t("words")}
          </span>
          <span className="status-meta">
            <strong>{counts ? format.format(counts.chars) : "…"}</strong> {t("chars")}
          </span>
        </div>}
      </div>
    </footer>
  )
}
