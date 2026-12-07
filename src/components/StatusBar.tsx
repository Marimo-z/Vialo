import { useSyncExternalStore } from "react"
import { documents } from "../docs"
import { countText } from "../editor/words"
import { t } from "../i18n"
import { useWorkspace } from "../store"
import {
  cycleLineEnding,
  toggleAutoSave,
  toggleFocusMode,
  toggleSidebar,
  toggleSource,
  toggleSplitPreview,
  toggleTypewriterMode,
} from "../workspace"
import { TipButton } from "./Tip"

function IconSidebar({ collapsed }: { collapsed: boolean }) {
  return (
    <svg aria-hidden="true" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 16 16">
      {collapsed ? <path d="M6 3.5 10.5 8 6 12.5" /> : <path d="M10 3.5 5.5 8 10 12.5" />}
      <path d="M3 2.5h10v11H3z" opacity="0.35" />
    </svg>
  )
}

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
    <svg aria-hidden="true" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" viewBox="0 0 16 16">
      <path d="M3 2.5h10v11H3z" />
      <path d="M8 2.5v11" />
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

export function StatusBar() {
  const activeId = useWorkspace((state) => state.activeId)
  const status = useWorkspace((state) => state.status)
  const collapsed = useWorkspace((state) => state.sidebarCollapsed)
  const focusMode = useWorkspace((state) => state.focusMode)
  const typewriterMode = useWorkspace((state) => state.typewriterMode)
  const autoSave = useWorkspace((state) => state.autoSave)
  const sourceMode = useWorkspace((state) => state.tabs.find((tab) => tab.id === state.activeId)?.sourceMode ?? false)
  const splitPreview = useWorkspace((state) => state.splitPreview)
  const ending = useWorkspace((state) => state.tabs.find((tab) => tab.id === state.activeId)?.lineEnding ?? "lf")
  const text = useSyncExternalStore(
    (listener) => documents.subscribe(listener),
    () => documents.get(activeId)?.text ?? "",
    () => "",
  )
  const counts = countText(text)
  const format = new Intl.NumberFormat(document.documentElement.lang || "en")

  return (
    <footer className="statusbar">
      <div className="status-left">
        <TipButton className="icon-button" onClick={toggleSidebar} tip={t("sidebar")}>
          <IconSidebar collapsed={collapsed} />
        </TipButton>
        <TipButton className={sourceMode && !splitPreview ? "icon-button is-on" : "icon-button"} onClick={toggleSource} tip={t("toggleSource")}>
          <IconSource />
        </TipButton>
        <TipButton className={splitPreview ? "icon-button is-on" : "icon-button"} onClick={toggleSplitPreview} tip={t("splitPreview")}>
          <IconSplit />
        </TipButton>
        <TipButton className={focusMode ? "icon-button is-on" : "icon-button"} onClick={toggleFocusMode} tip={t("focusMode")}>
          <IconFocus />
        </TipButton>
        <TipButton
          className={typewriterMode ? "icon-button is-on" : "icon-button"}
          onClick={toggleTypewriterMode}
          tip={t("typewriterMode")}
        >
          <IconTypewriter />
        </TipButton>
        {status ? <span className="status-note">{status}</span> : null}
      </div>
      <div className="status-right">
        <TipButton className={autoSave ? "status-chip is-on" : "status-chip"} onClick={toggleAutoSave} tip={t("saveMode")}>
          {autoSave ? t("autoSave") : t("manualSave")}
        </TipButton>
        <TipButton className="status-chip" onClick={cycleLineEnding} tip={t("lineEnding")}>
          {ending === "crlf" ? "CRLF" : "LF"}
        </TipButton>
        <span>
          {format.format(counts.words)} {t("words")}
        </span>
        <span>
          {format.format(counts.chars)} {t("chars")}
        </span>
      </div>
    </footer>
  )
}
