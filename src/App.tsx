import { useEffect, useRef } from "react"
import logo from "../logo.svg"
import { AiPanel } from "./components/AiPanel"
import { CommandPalette } from "./components/CommandPalette"
import { EditorContextMenu } from "./components/EditorContextMenu"
import { EditorPane } from "./components/EditorPane"
import { FindBar } from "./components/FindBar"
import { FormatToolbar } from "./components/FormatToolbar"
import { MenuBar } from "./components/MenuBar"
import { PreviewPane } from "./components/PreviewPane"
import { Prompt, Toast } from "./components/Prompt"
import { SettingsPanel } from "./components/SettingsPanel"
import { Sidebar } from "./components/Sidebar"
import { StatusBar } from "./components/StatusBar"
import { TabStrip } from "./components/TabStrip"
import { editorBridge } from "./editor/bridge"
import { t } from "./i18n"
import { parentDir } from "./lib/paths"
import { useWorkspace } from "./store"
import { applyDocumentLang, applyTheme, applyTypography, newUntitled, openFolder, startWorkspace, syncWindowTitle } from "./workspace"

export function App() {
  const ready = useWorkspace((state) => state.ready)
  const collapsed = useWorkspace((state) => state.sidebarCollapsed)
  const aiPanelOpen = useWorkspace((state) => state.aiPanelOpen)
  const focusMode = useWorkspace((state) => state.focusMode)
  const width = useWorkspace((state) => state.sidebarWidth)
  const active = useWorkspace((state) => state.tabs.find((tab) => tab.id === state.activeId) ?? null)
  const generation = useWorkspace((state) => (active ? state.docGen[active.id] ?? 0 : 0))
  const theme = useWorkspace((state) => state.theme)
  const locale = useWorkspace((state) => state.locale)
  const localeEpoch = useWorkspace((state) => state.localeEpoch)
  const fontSize = useWorkspace((state) => state.fontSize)
  const contentWidth = useWorkspace((state) => state.contentWidth)
  const splitPreview = useWorkspace((state) => state.splitPreview)
  const dirty = useWorkspace((state) => (active ? !!state.dirty[active.id] : false))
  const dragging = useRef(false)

  useEffect(() => startWorkspace(), [])
  useEffect(() => applyTheme(theme), [theme])
  useEffect(() => {
    applyDocumentLang()
  }, [locale, localeEpoch])
  useEffect(() => applyTypography(fontSize, contentWidth), [fontSize, contentWidth])
  useEffect(() => {
    syncWindowTitle()
  }, [active?.id, active?.path, dirty])

  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      if (!dragging.current) return
      useWorkspace.getState().setSidebarWidth(event.clientX)
    }
    const onUp = () => {
      if (!dragging.current) return
      dragging.current = false
      document.body.classList.remove("is-resizing", "is-resizing-sidebar")
    }
    window.addEventListener("pointermove", onMove)
    window.addEventListener("pointerup", onUp)
    return () => {
      window.removeEventListener("pointermove", onMove)
      window.removeEventListener("pointerup", onUp)
    }
  }, [])

  if (!ready) {
    return (
      <div className="splash">
        <img src={logo} alt="" />
        <strong>Vialo</strong>
        <span>{t("loading")}</span>
      </div>
    )
  }

  const shellClass = [
    "shell",
    collapsed ? "is-collapsed" : "",
    focusMode ? "is-focus" : "",
  ]
    .filter(Boolean)
    .join(" ")

  return (
    <div className={shellClass}>
      <MenuBar />
      <div className="shell-body">
        {collapsed ? null : (
          <>
            <Sidebar onJump={(pos) => editorBridge.current?.scrollTo(pos)} width={width} />
            <div
              className="sidebar-resizer"
              onPointerDown={(event) => {
                event.preventDefault()
                dragging.current = true
                document.body.classList.add("is-resizing", "is-resizing-sidebar")
              }}
            />
          </>
        )}
        <div className="workspace">
          <TabStrip />
          <FormatToolbar />
          <FindBar />
          {active ? (
            <div className={splitPreview ? "editor-split" : "editor-main"}>
              <EditorPane
                generation={generation}
                id={active.id}
                noteDir={active.path ? parentDir(active.path) : ""}
                sourceMode={active.sourceMode || splitPreview}
              />
              {splitPreview ? (
                <PreviewPane id={active.id} noteDir={active.path ? parentDir(active.path) : ""} />
              ) : null}
            </div>
          ) : (
            <section className="welcome">
              <div className="welcome-mark" aria-hidden="true">
                <img src={logo} alt="" />
              </div>
              <p className="welcome-brand">Vialo</p>
              <div className="welcome-actions">
                <button className="primary" onClick={() => void openFolder()} type="button">
                  {t("openFolder")}
                </button>
                <button onClick={newUntitled} type="button">
                  {t("newFile")}
                </button>
              </div>
            </section>
          )}
          <StatusBar />
        </div>
        {aiPanelOpen ? <AiPanel /> : null}
      </div>
      <Prompt />
      <SettingsPanel />
      <CommandPalette />
      <EditorContextMenu />
      <Toast />
    </div>
  )
}
