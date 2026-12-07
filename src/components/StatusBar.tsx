import { useSyncExternalStore } from "react"
import { documents } from "../docs"
import { countText } from "../editor/words"
import { t } from "../i18n"
import { useWorkspace } from "../store"
import { toggleFocusMode, toggleSidebar, toggleSource, toggleTypewriterMode } from "../workspace"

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
  const sourceMode = useWorkspace((state) => state.tabs.find((tab) => tab.id === state.activeId)?.sourceMode ?? false)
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
        <button className="icon-button" onClick={toggleSidebar} title={t("sidebar")} type="button">
          <IconSidebar collapsed={collapsed} />
        </button>
        <button className={sourceMode ? "icon-button is-on" : "icon-button"} onClick={toggleSource} title={t("toggleSource")} type="button">
          <IconSource />
        </button>
        <button className={focusMode ? "icon-button is-on" : "icon-button"} onClick={toggleFocusMode} title={t("focusMode")} type="button">
          <IconFocus />
        </button>
        <button
          className={typewriterMode ? "icon-button is-on" : "icon-button"}
          onClick={toggleTypewriterMode}
          title={t("typewriterMode")}
          type="button"
        >
          <IconTypewriter />
        </button>
        <span className="status-note">{status}</span>
      </div>
      <div className="status-right">
        <span>{ending === "crlf" ? "CRLF" : "LF"}</span>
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
