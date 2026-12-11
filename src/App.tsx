import { useEffect, useLayoutEffect, useState } from "react"
import { AiPanel } from "./components/AiPanel"
import { CommandPalette } from "./components/CommandPalette"
import { EditorContextMenu } from "./components/EditorContextMenu"
import { EditorPane } from "./components/EditorPane"
import { FindBar } from "./components/FindBar"
import { FormatToolbar } from "./components/FormatToolbar"
import { FrontmatterBar } from "./components/FrontmatterBar"
import { SelectionAiBar } from "./components/SelectionAiBar"
import { MenuBar } from "./components/MenuBar"
import { PreviewPane } from "./components/PreviewPane"
import { Prompt, Toast } from "./components/Prompt"
import { SettingsPanel } from "./components/SettingsPanel"
import { AboutDialog } from "./components/AboutDialog"
import { ShortcutsHelp } from "./components/ShortcutsHelp"
import { Sidebar } from "./components/Sidebar"
import { StatusBar } from "./components/StatusBar"
import { TabStrip } from "./components/TabStrip"
import { Welcome } from "./components/Welcome"
import { PanelResizer } from "./components/PanelResizer"
import { editorBridge } from "./editor/bridge"
import { dismissLaunchScreen } from "./launch"
import { panelLayout } from "./lib/panelLayout"
import { parentDir } from "./lib/paths"
import { useWorkspace } from "./store"
import { applyDocumentLang, applyTheme, applyTypography, startWorkspace, syncWindowTitle } from "./workspace"

export function App() {
  const ready = useWorkspace((state) => state.ready)
  const collapsed = useWorkspace((state) => state.sidebarCollapsed)
  const aiPanelOpen = useWorkspace((state) => state.aiPanelOpen)
  const focusMode = useWorkspace((state) => state.focusMode)
  const readOnlyMode = useWorkspace((state) => state.readOnlyMode)
  const width = useWorkspace((state) => state.sidebarWidth)
  const aiWidth = useWorkspace((state) => state.aiPanelWidth)
  const active = useWorkspace((state) => state.tabs.find((tab) => tab.id === state.activeId) ?? null)
  const sourcePath = active?.path ?? active?.recoveredFrom
  const noteDir = sourcePath ? parentDir(sourcePath) : ""
  const generation = useWorkspace((state) => (active ? state.docGen[active.id] ?? 0 : 0))
  const theme = useWorkspace((state) => state.theme)
  const locale = useWorkspace((state) => state.locale)
  const localeEpoch = useWorkspace((state) => state.localeEpoch)
  const fontSize = useWorkspace((state) => state.fontSize)
  const editorFont = useWorkspace((state) => state.editorFont)
  const monoFont = useWorkspace((state) => state.monoFont)
  const lineHeight = useWorkspace((state) => state.lineHeight)
  const contentWidth = useWorkspace((state) => state.contentWidth)
  const splitPreview = useWorkspace((state) => state.splitPreview)
  const dirty = useWorkspace((state) => (active ? !!state.dirty[active.id] : false))
  const [viewport, setViewport] = useState(() => window.innerWidth)
  const panels = panelLayout(viewport, collapsed ? null : width, aiPanelOpen ? aiWidth : null)

  useEffect(() => startWorkspace(), [])
  useLayoutEffect(() => { if (ready) return dismissLaunchScreen() }, [ready])
  useEffect(() => { if (ready) applyTheme(theme) }, [ready, theme])
  useEffect(() => {
    if (ready) applyDocumentLang()
  }, [ready, locale, localeEpoch])
  useEffect(
    () => applyTypography(fontSize, contentWidth),
    [fontSize, contentWidth, editorFont, monoFont, lineHeight],
  )
  useEffect(() => {
    syncWindowTitle()
  }, [active?.id, active?.path, dirty])

  useEffect(() => {
    const onResize = () => setViewport(window.innerWidth)
    window.addEventListener("resize", onResize)
    return () => window.removeEventListener("resize", onResize)
  }, [])

  if (!ready) return null // The static launch screen is already visible.

  const shellClass = [
    "shell",
    collapsed ? "is-collapsed" : "",
    focusMode ? "is-focus" : "",
    readOnlyMode ? "is-readonly" : "",
  ]
    .filter(Boolean)
    .join(" ")

  return (
    <div className={shellClass}>
      <MenuBar />
      <div className="shell-body">
        {collapsed ? null : (
          <>
            <Sidebar onJump={(pos) => editorBridge.current?.scrollTo(pos)} width={panels.left} />
            <PanelResizer panel="sidebar" width={panels.left} max={panels.leftMax} />
          </>
        )}
        <div className="workspace">
          <TabStrip />
          <FormatToolbar />
          <FrontmatterBar />
          <FindBar />
          {active ? (
            <div className={splitPreview ? "editor-split" : "editor-main"}>
              <EditorPane
                generation={generation}
                id={active.id}
                noteDir={noteDir}
                sourceMode={active.sourceMode || splitPreview}
              />
              {splitPreview ? (
                <PreviewPane id={active.id} noteDir={noteDir} />
              ) : null}
            </div>
          ) : <Welcome />}
          <StatusBar />
        </div>
        {aiPanelOpen ? <AiPanel width={panels.right} maxWidth={panels.rightMax} /> : null}
      </div>
      <Prompt />
      <SettingsPanel />
      <ShortcutsHelp />
      <AboutDialog />
      <CommandPalette />
      <EditorContextMenu />
      <SelectionAiBar />
      <Toast />
    </div>
  )
}
