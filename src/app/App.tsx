import { previewPath } from "../shared/lib/imageSrc"
import { FloatingMenu } from "../shared/ui/FloatingMenu"
import { anchorFromPoint, type MenuAnchor } from "../shared/lib/placeMenu"
import { openPath } from "../features/workspace/workspace"
import { isImage, isPlain } from "../shared/textFiles"
import { isTauri } from "@tauri-apps/api/core"
import { InlineAi } from "../features/ai/InlineAi"
import { useRef, lazy, Suspense, useEffect, useLayoutEffect, useState } from "react"
import { BackToTop } from "../shared/ui/BackToTop"
import { CommandPalette } from "./CommandPalette"
import { EditorContextMenu } from "../features/editor/EditorContextMenu"
import { FindBar } from "../features/editor/FindBar"
import { FormatToolbar } from "../features/editor/FormatToolbar"
import { FrontmatterBar } from "../features/editor/FrontmatterBar"
import { SelectionAiBar } from "../features/ai/SelectionAiBar"
import { MenuBar } from "./MenuBar"
import { Prompt, Toast } from "../shared/ui/Prompt"
import { AboutDialog } from "./AboutDialog"
import { ShortcutsHelp } from "./ShortcutsHelp"
import { Sidebar } from "../features/sidebar/Sidebar"
import { StatusBar } from "../features/editor/StatusBar"
import { TabStrip } from "../features/workspace/TabStrip"
import { Welcome } from "../features/workspace/Welcome"
import { PanelResizer } from "../shared/ui/PanelResizer"
import type { AnchoredHeading } from "../features/editor/outline"
import { editorBridge } from "../features/editor/bridge"
import { dismissLaunchScreen } from "./launch"
import { panelLayout } from "../shared/lib/panelLayout"
import { parentDir } from "../shared/lib/paths"
import { activeReadOnly, sidebarHidden, useWorkspace } from "../features/workspace/store"
import { GUIDE_ID } from "./guide"
import { t } from "../shared/i18n"
import { api } from "../shared/api"
import { openDroppedItems, createPractice, refreshGuide, setSidebarMode, applyDocumentLang, applyTheme, applyTypography, startWorkspace, syncWindowTitle } from "../features/workspace/workspace"

const EditorPane = lazy(() => import("../features/editor/EditorPane").then(module => ({ default: module.EditorPane })))
const SettingsPanel = lazy(() => import("../features/settings/SettingsPanel").then(module => ({ default: module.SettingsPanel })))

const AiPanel = lazy(() => import("../features/ai/AiPanel").then(module => ({ default: module.AiPanel })))

const ImagePreview = lazy(() => import("../features/editor/ImagePreview"))
const PreviewPane = lazy(() => import("../features/editor/PreviewPane").then(module => ({ default: module.PreviewPane })))

export function App() {
  const settingsOpen = useWorkspace(state => state.settingsOpen)
  const ready = useWorkspace((state) => state.ready)
  const collapsed = useWorkspace(sidebarHidden)
  const aiPanelOpen = useWorkspace((state) => state.aiPanelOpen)
  const focusMode = useWorkspace((state) => state.focusMode)
  const readOnlyMode = useWorkspace(activeReadOnly)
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
  const showBackToTop = useWorkspace((state) => state.showBackToTop)
  const image = isImage(sourcePath)
  const plain = isPlain(sourcePath)
  const splitPreview = useWorkspace((state) => state.splitPreview) && !plain
  const dirty = useWorkspace((state) => (active ? !!state.dirty[active.id] : false))
  const [outlineJump, setOutlineJump] = useState<{ id: string; slug: string } | null>(null)
  const [viewport, setViewport] = useState(() => window.innerWidth)
  const panels = panelLayout(viewport, collapsed ? null : width, aiPanelOpen ? aiWidth : null)

  useEffect(() => startWorkspace(), [])
  const lastImage = useRef<{ path: string; x: number; y: number; tab?: string } | null>(null)
  const [photoMenu, setPhotoMenu] = useState<{ path: string; anchor: MenuAnchor } | null>(null)
  const [dragging, setDragging] = useState(false)
  useEffect(() => {
    if (!ready || !isTauri()) return
    let active = true
    const subscription = api.onWorkspaceDrop((phase) => {
      if (!active) return
      const { dialog, settingsOpen } = useWorkspace.getState()
      const blocked = Boolean(dialog || settingsOpen)
      setDragging(!blocked && phase === "enter")
      if (!blocked && phase === "drop") void openDroppedItems()
    }).catch((error) => console.error("Workspace drop listener", error))
    return () => {
      active = false
      void subscription.then((unlisten) => unlisten?.())
    }
  }, [ready])
  useEffect(() => { setOutlineJump(null) }, [active?.id, splitPreview])
  useLayoutEffect(() => { if (ready) return dismissLaunchScreen() }, [ready])
  useEffect(() => { if (ready) applyTheme(theme) }, [ready, theme])
  useEffect(() => {
    if (ready) {
      applyDocumentLang()
      refreshGuide()
    }
  }, [ready, locale, localeEpoch])
  useEffect(
    () => applyTypography(fontSize, contentWidth),
    [fontSize, contentWidth, editorFont, monoFont, lineHeight],
  )
  useEffect(() => {
    syncWindowTitle()
  }, [active?.id, active?.path, dirty])

  const shellBody = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const body = shellBody.current
    if (!body) return
    const onResize = () => {
      const available = body.clientWidth || window.innerWidth
      setViewport(available)
      const compactPanels = available <= 710
      if (compactPanels !== useWorkspace.getState().compactPanels) useWorkspace.setState({ compactPanels })
    }
    onResize()
    if (typeof ResizeObserver === "undefined") return
    const observer = new ResizeObserver(onResize)
    observer.observe(body)
    return () => observer.disconnect()
  }, [ready])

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
      {dragging && <div className="workspace-drop"><span>{t("dropHint")}</span></div>}
      <MenuBar />
      <div className="shell-body" ref={shellBody}>
        {collapsed ? null : (
          <>
            <Sidebar onJump={(heading: AnchoredHeading) => {
              if (!active) return
              editorBridge.current?.scrollToDocument(active.id, heading.pos)
              if (splitPreview) setOutlineJump({ id: active.id, slug: heading.slug })
            }} width={panels.left} />
            <PanelResizer panel="sidebar" width={panels.left} max={panels.leftMax} />
          </>
        )}
        <div className="workspace" onMouseDownCapture={event => {
          // The first click can replace a live image widget with Markdown source.
          const first = lastImage.current
          lastImage.current = null
          if (image || event.button !== 0) return
          if (event.detail === 2 && first && first.tab === active?.id && Math.hypot(event.clientX - first.x, event.clientY - first.y) < 8) {
            event.preventDefault()
            event.stopPropagation()
            void openPath(first.path)
          } else if (event.target instanceof HTMLImageElement) {
            const path = previewPath(event.target)
            if (path && isImage(path)) lastImage.current = { path, tab: active?.id, x: event.clientX, y: event.clientY }
          }
        }} onContextMenuCapture={event => {
          if (!(event.target instanceof HTMLImageElement) || image) return
          const path = previewPath(event.target)
          if (path && isImage(path)) {
            event.preventDefault()
            event.stopPropagation()
            setPhotoMenu({ path, anchor: anchorFromPoint(event.clientX, event.clientY) })
          }
        }}>
          {photoMenu && <FloatingMenu anchor={photoMenu.anchor} onClose={() => setPhotoMenu(null)}>
            <button onClick={() => { setPhotoMenu(null); void openPath(photoMenu.path) }}>{t("imagePreview")}</button>
          </FloatingMenu>}
          <TabStrip />
          {active?.id === GUIDE_ID && (
            <div className="format-toolbar" role="group" aria-label={t("markdownGuide")}>
              <button type="button" onClick={() => setSidebarMode("outline")}>{t("outline")}</button>
              <button type="button" onClick={createPractice}>{t("guidePractice")}</button>
            </div>
          )}
          {active && !readOnlyMode && <FormatToolbar plain={plain} />}
          {active && !plain && !readOnlyMode && <FrontmatterBar key={active?.id} />}
          {!image && <FindBar />}
          {active ? (
            <div style={image ? { display: "none" } : undefined} className={splitPreview ? "editor-split" : "editor-main"}>
              <Suspense fallback={null}>
                <EditorPane
                  generation={generation}
                  id={active.id}
                  noteDir={noteDir}
                  sourceMode={active.sourceMode || splitPreview}
                />
              </Suspense>
              <Suspense fallback={null}>
                {splitPreview && <PreviewPane id={active.id} noteDir={noteDir} outlineJump={outlineJump} />}
                {!image && showBackToTop && <BackToTop id={active.id} split={splitPreview} />}
              </Suspense>
            </div>
          ) : <Welcome />}
          {image && active && sourcePath ? <Suspense fallback={null}>
            <ImagePreview key={JSON.stringify([active.id, sourcePath])} id={active.id} path={sourcePath} />
          </Suspense> : <StatusBar />}
        </div>
        {aiPanelOpen && <Suspense fallback={null}><AiPanel width={panels.right} maxWidth={panels.rightMax} /></Suspense>}
      </div>
      <Prompt />
      {settingsOpen && <Suspense fallback={null}><SettingsPanel /></Suspense>}
      <ShortcutsHelp />
      <AboutDialog />
      <CommandPalette />
      <EditorContextMenu />
      <SelectionAiBar />
      <InlineAi />
      <Toast />
    </div>
  )
}
