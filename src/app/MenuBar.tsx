import { useShortcut } from "./keybindings"
import { formats, formatLabel } from "../features/export/formats"
import { runExport } from "../features/export/runExport"
import { runWindowAction, windowActions } from "./windowActions"
import { aiPanelShortcut, reopenShortcut, replaceShortcut, sidebarShortcut } from "../shared/lib/panelShortcuts"
import { isPlain, isViewer } from "../shared/textFiles"
import { markdownCommand } from "../features/editor/bridge"
import { undoShortcut, redoShortcut } from "../features/editor/historyShortcuts"
import { changeZoom, maxZoom, minZoom, useZoom } from "./zoom"
import { GUIDE_ID } from "./guide"
import { selectPalette } from "../features/settings/prefs"
import { palettes, type PaletteId } from "../themes"
import { moveMenuFocus } from "../shared/lib/menuKeys"
import { FLYOUT_GAP } from "../shared/lib/placeMenu"
import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { editorBridge, requiresEditing } from "../features/editor/bridge"
import { printActive } from "../features/export/pdfAction"
import { IconTipButton } from "../shared/ui/Tip"
import { api } from "../shared/api"
import { currentLang, languageChoices, localeNativeLabel, t } from "../shared/i18n"
import { LINKS } from "../features/workspace/links"
import { activeReadOnly, sidebarHidden, useWorkspace } from "../features/workspace/store"
import { checkForUpdates } from "./update"
import {
  newUntitled,
  openGuide,
  openFile,
  reopenClosed,
  openFolder,
  openGlobalSearch,
  openPalette,
  saveActive,
  saveActiveAs,
  setAutoSave,
  setLocale,
  setSidebarMode,
  setTheme,
  toggleAiPanel,
  toggleFocusMode,
  toggleReadOnlyMode,
  toggleSidebar,
  toggleSource,
  toggleSplitPreview,
  toggleToolbar,
  toggleTypewriterMode,
} from "../features/workspace/workspace"

type MenuId = "file" | "edit" | "paragraph" | "format" | "view" | "theme" | "language" | "help"

type MenuItem = {
  id: string
  label?: string
  shortcut?: string
  action?: () => void
  checked?: boolean
  palette?: { id: PaletteId; mode: keyof typeof palettes }
  sep?: boolean
}

function menuLabel(base: string, accelerator: string) {
  const lang = currentLang()
  return lang === "zh" || lang === "zh-TW" ? `${base}(${accelerator})` : base
}

function ZoomControls() {
  const percent = useZoom(state => state.percent)
  return <>
    <div className="menu-zoom" role="group" aria-label={t("zoom")}>
      <span>{t("zoom")}</span>
      <button type="button" disabled={percent <= minZoom} aria-label={t("zoomOut")}
        data-tip={t("zoomOut") + " (Ctrl+Alt+-)"} onClick={() => void changeZoom(-1)}>−</button>
      <button type="button" className="zoom-value" aria-label={t("zoomReset") + " · " + percent + "%"}
        data-tip={t("zoomReset") + " (Ctrl+Alt+0)"} onClick={() => void changeZoom(0)}>
        <span aria-live="polite">{percent}%</span>
      </button>
      <button type="button" disabled={percent >= maxZoom} aria-label={t("zoomIn")}
        data-tip={t("zoomIn") + " (Ctrl+Alt++)"} onClick={() => void changeZoom(1)}>+</button>
    </div>
    <div className="menubar-sep" />
  </>
}

export function MenuBar() {
  const shortcutText = useShortcut()
  const fullscreen = useFullscreen()
  const fullscreenLabel = t(fullscreen ? "exitFullscreen" : "enterFullscreen")
  const fullscreenKey = shortcutText("F11")
  const [open, setOpen] = useState<MenuId | null>(null)
  const root = useRef<HTMLElement>(null)
  const [sub, setSub] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const submenu = useRef<HTMLDivElement>(null)
  const previous = useRef<HTMLElement | null>(null)
  const focusExport = useRef(false)
  function focusFormat() {
    const bare = useWorkspace.getState().exportBareHtml
    submenu.current?.querySelectorAll("button")[bare ? formats.indexOf("bare") : 0]?.focus()
  }
  function expandExports() {
    if (submenu.current) return focusFormat()
    focusExport.current = true
    setOpen("file")
    setSub(true)
  }
  const theme = useWorkspace((state) => state.theme)
  const selected = useWorkspace(state => state.palettes)
  const collapsed = useWorkspace(sidebarHidden)
  const sidebarMode = useWorkspace((state) => state.sidebarMode)
  const aiPanelOpen = useWorkspace((state) => state.aiPanelOpen)
  const sourceMode = useWorkspace((state) => state.tabs.find((tab) => tab.id === state.activeId)?.sourceMode ?? false)
  const toolbarVisible = useWorkspace((state) => state.toolbarVisible)
  const focusMode = useWorkspace((state) => state.focusMode)
  const typewriterMode = useWorkspace((state) => state.typewriterMode)
  const documentPath = useWorkspace(state => {
    const tab = state.tabs.find(item => item.id === state.activeId)
    return tab?.path ?? tab?.recoveredFrom
  })
  const guide = useWorkspace(state => state.activeId === GUIDE_ID) || isViewer(documentPath)
  const readOnlyMode = useWorkspace(activeReadOnly)
  const splitPreview = useWorkspace((state) => state.splitPreview)
  const autoSave = useWorkspace((state) => state.autoSave)
  const locale = useWorkspace((state) => state.locale)

  useEffect(() => {
    const show = () => {
      if (isPlain(documentPath)) return
      if (!root.current?.contains(document.activeElement)) previous.current = document.activeElement as HTMLElement
      expandExports()
    }
    window.addEventListener("vialo-export-menu", show)
    return () => window.removeEventListener("vialo-export-menu", show)
  }, [documentPath])
  useLayoutEffect(() => {
    if (open !== "file") setSub(false)
    if (!open) previous.current = null
    if (!sub || open !== "file") return
    const place = () => {
      const button = trigger.current, panel = submenu.current
      const parent = button?.parentElement
      if (!button || !parent || !panel) return
      button.scrollIntoView({ block: "nearest" })
      const bounds = button.getBoundingClientRect()
      const menu = parent.getBoundingClientRect()
      const gap = parseFloat(getComputedStyle(panel).getPropertyValue("--menu-gap"))
      const left = menu.right + FLYOUT_GAP
      panel.style.left = left + "px"
      panel.style.setProperty("--available-width", window.innerWidth - left - 8 + "px")
      panel.style.maxHeight = window.innerHeight - menu.top - gap + "px"
      panel.style.top = Math.max(menu.top, Math.min(bounds.top - 6, window.innerHeight - panel.offsetHeight - gap)) + "px"
    }
    place()
    if (focusExport.current) {
      focusExport.current = false
      focusFormat()
    }
    window.addEventListener("resize", place)
    return () => window.removeEventListener("resize", place)
  }, [sub, open, locale])

  useLayoutEffect(() => {
    if (!open) return
    const panel = root.current?.querySelector<HTMLElement>(".menubar-dropdown")
    if (!panel) return
    const place = () => {
      const left = panel.parentElement!.getBoundingClientRect().left
      panel.style.left = Math.min(0, window.innerWidth - 8 - left - panel.offsetWidth) + "px"
    }
    place()
    window.addEventListener("resize", place)
    return () => window.removeEventListener("resize", place)
  }, [open, locale])

  useEffect(() => {
    if (!open) return
    const onPointer = (event: MouseEvent) => {
      if (!(event.target as Element).closest(".menubar-item")) setOpen(null)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.isComposing || event.defaultPrevented) return
      const active = root.current?.querySelector(".menubar-item.is-open")
      if (event.key === "ArrowRight" && event.target === trigger.current) {
        event.preventDefault()
        expandExports()
        return
      }
      if (submenu.current && event.key === "ArrowLeft") {
        event.preventDefault()
        event.stopPropagation()
        setSub(false)
        trigger.current?.focus()
        return
      }
      if (event.key === "Escape" || event.key === "Tab") {
        if (event.key === "Escape") event.preventDefault()
        const restore = previous.current ?? active?.querySelector("button")
        restore?.focus()
        setOpen(null)
      } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        const buttons = [...(root.current?.querySelectorAll<HTMLButtonElement>(".menubar-item > button") ?? [])]
        if (!buttons.length) return
        event.preventDefault()
        const i = buttons.findIndex(button => button.parentElement === active)
        const next = buttons[(i + (event.key === "ArrowLeft" ? -1 : 1) + buttons.length) % buttons.length]
        next.focus()
        next.click()
        requestAnimationFrame(() => next.parentElement?.querySelector<HTMLButtonElement>(".menubar-dropdown button:not(:disabled)")?.focus())
      } else {
        moveMenuFocus(event, submenu.current ?? active?.querySelector(".menubar-dropdown"))
        if (event.defaultPrevented) event.stopPropagation()
      }
    }
    const onBlur = () => setOpen(null)
    window.addEventListener("blur", onBlur)
    window.addEventListener("mousedown", onPointer)
    window.addEventListener("keydown", onKey, true)
    return () => {
      window.removeEventListener("blur", onBlur)
      window.removeEventListener("mousedown", onPointer)
      window.removeEventListener("keydown", onKey, true)
    }
  }, [open])

  const menus: { id: MenuId; label: string; items: MenuItem[] }[] = [
    {
      id: "file",
      label: menuLabel(t("menuFile"), "F"),
      items: [
        { id: "new", label: t("newFile"), shortcut: "Ctrl+N", action: newUntitled },
        { id: "open", label: t("openFile"), shortcut: "Ctrl+O", action: () => void openFile() },
        { id: "reopenClosed", label: t("reopenClosed"), shortcut: reopenShortcut, action: () => void reopenClosed() },
        { id: "folder", label: t("openFolder"), shortcut: "Ctrl+Shift+O", action: () => void openFolder() },
        { id: "sep-save", sep: true },
        { id: "save", label: t("save"), shortcut: "Ctrl+S", action: () => void saveActive() },
        { id: "saveAs", label: t("saveAs"), shortcut: "Ctrl+Shift+S", action: () => void saveActiveAs() },
        {
          id: "manualSave",
          label: t("manualSave"),
          checked: !autoSave,
          action: () => void setAutoSave(false),
        },
        {
          id: "autoSave",
          label: t("autoSave"),
          checked: autoSave,
          action: () => void setAutoSave(true),
        },
        { id: "sep-export", sep: true },
        { id: "export", label: t("settingsExport"), shortcut: "Ctrl+Shift+E  ›" },
        { id: "printDocument", label: t("printDocument"), action: () => void printActive() },
        {
          id: "preferences",
          label: t("preferences"),
          shortcut: "Ctrl+,",
          action: () => useWorkspace.getState().setSettingsOpen(true),
        },
      ],
    },
    {
      id: "edit",
      label: menuLabel(t("menuEdit"), "E"),
      items: [
        { id: "undo", label: t("undo"), shortcut: undoShortcut, action: () => editorBridge.current?.undo() },
        { id: "redo", label: t("redo"), shortcut: redoShortcut, action: () => editorBridge.current?.redo() },
        { id: "sep-clip", sep: true },
        { id: "cut", label: t("cut"), shortcut: "Ctrl+X", action: () => editorBridge.current?.cut() },
        { id: "copy", label: t("copy"), shortcut: "Ctrl+C", action: () => editorBridge.current?.copy() },
        { id: "paste", label: t("paste"), shortcut: "Ctrl+V", action: () => editorBridge.current?.paste() },
        { id: "selectAll", label: t("selectAll"), shortcut: "Ctrl+A", action: () => editorBridge.current?.selectAll() },
        { id: "sep-as", sep: true },
        {
          id: "copyMd",
          label: t("copyAsMarkdown"),
          shortcut: "Ctrl+Shift+C",
          action: () => editorBridge.current?.copyAsMarkdown(),
        },
        {
          id: "pastePlain",
          label: t("pasteAsPlain"),
          shortcut: "Ctrl+Shift+V",
          action: () => editorBridge.current?.pasteAsPlain(),
        },
        { id: "sep-move", sep: true },
        {
          id: "lineUp",
          label: t("moveLineUp"),
          shortcut: "Alt+↑",
          action: () => editorBridge.current?.moveLineUp(),
        },
        {
          id: "lineDown",
          label: t("moveLineDown"),
          shortcut: "Alt+↓",
          action: () => editorBridge.current?.moveLineDown(),
        },
        { id: "sep-find", sep: true },
        { id: "find", label: t("find"), shortcut: "Ctrl+F", action: () => useWorkspace.getState().setFind(true, false) },
        { id: "replace", label: t("replace"), shortcut: replaceShortcut, action: () => useWorkspace.getState().setFind(true, true) },
        { id: "global", label: t("globalSearch"), shortcut: "Ctrl+Shift+F", action: openGlobalSearch },
        { id: "quickOpen", label: t("quickOpen"), shortcut: "Ctrl+P", action: () => openPalette("files") },
        { id: "commands", label: t("commandPalette"), shortcut: "Ctrl+Shift+P", action: () => openPalette("commands") },
      ],
    },
    {
      id: "paragraph",
      label: menuLabel(t("menuParagraph"), "P"),
      items: [
        { id: "h1", label: t("heading1"), shortcut: "Ctrl+1", action: () => editorBridge.current?.heading(1) },
        { id: "h2", label: t("heading2"), shortcut: "Ctrl+2", action: () => editorBridge.current?.heading(2) },
        { id: "h3", label: t("heading3"), shortcut: "Ctrl+3", action: () => editorBridge.current?.heading(3) },
        { id: "h4", label: t("heading4"), shortcut: "Ctrl+4", action: () => editorBridge.current?.heading(4) },
        { id: "h5", label: t("heading5"), shortcut: "Ctrl+5", action: () => editorBridge.current?.heading(5) },
        { id: "h6", label: t("heading6"), shortcut: "Ctrl+6", action: () => editorBridge.current?.heading(6) },
        { id: "paragraph", label: t("paragraph"), shortcut: "Ctrl+0", action: () => editorBridge.current?.clearHeading() },
        { id: "sep-block", sep: true },
        { id: "quote", label: t("quote"), action: () => editorBridge.current?.quote() },
        { id: "bullet", label: t("bulletList"), shortcut: "Ctrl+Shift+8", action: () => editorBridge.current?.bullet() },
        { id: "ordered", label: t("orderedList"), shortcut: "Ctrl+Shift+7", action: () => editorBridge.current?.ordered() },
        { id: "task", label: t("taskList"), shortcut: "Ctrl+Shift+9", action: () => editorBridge.current?.task() },
        { id: "sep-alert", sep: true },
        { id: "alertNote", label: t("alertNote"), action: () => editorBridge.current?.alert("NOTE") },
        { id: "alertTip", label: t("alertTip"), action: () => editorBridge.current?.alert("TIP") },
        { id: "alertImportant", label: t("alertImportant"), action: () => editorBridge.current?.alert("IMPORTANT") },
        { id: "alertWarning", label: t("alertWarning"), action: () => editorBridge.current?.alert("WARNING") },
        { id: "alertCaution", label: t("alertCaution"), action: () => editorBridge.current?.alert("CAUTION") },
        { id: "rule", label: t("horizontalRule"), action: () => editorBridge.current?.rule() },
      ],
    },
    {
      id: "format",
      label: menuLabel(t("menuFormat"), "O"),
      items: [
        { id: "bold", label: t("bold"), shortcut: "Ctrl+B", action: () => editorBridge.current?.bold() },
        { id: "italic", label: t("italic"), shortcut: "Ctrl+I", action: () => editorBridge.current?.italic() },
        { id: "strike", label: t("strike"), shortcut: "Ctrl+Shift+X", action: () => editorBridge.current?.strike() },
        { id: "code", label: t("inlineCode"), action: () => editorBridge.current?.code() },
        { id: "link", label: t("insertLink"), shortcut: "Ctrl+K", action: () => editorBridge.current?.link() },
        {
          id: "clearMarks",
          label: t("clearMarks"),
          action: () => editorBridge.current?.clearInlineMarks(),
        },
        { id: "sep-insert", sep: true },
        {
          id: "image",
          label: t("insertImage"),
          shortcut: "Ctrl+Shift+I",
          action: () => editorBridge.current?.pickImage(),
        },
        {
          id: "table",
          label: t("insertTable"),
          shortcut: "Ctrl+T",
          action: () => editorBridge.current?.insertTable(),
        },
        {
          id: "codeBlock",
          label: t("insertCodeBlock"),
          shortcut: "Ctrl+Shift+K",
          action: () => editorBridge.current?.insertCodeBlock(),
        },
        {
          id: "mathBlock",
          label: t("insertMathBlock"),
          shortcut: "Ctrl+Shift+M",
          action: () => editorBridge.current?.insertMathBlock(),
        },
      ],
    },
    {
      id: "view",
      label: menuLabel(t("menuView"), "V"),
      items: [
        { id: "sidebar", label: t("sidebar"), shortcut: sidebarShortcut, checked: !collapsed, action: toggleSidebar },
        {
          id: "filesMode",
          label: t("filesMode"),
          shortcut: "Ctrl+Shift+1",
          checked: !collapsed && sidebarMode === "files",
          action: () => setSidebarMode("files"),
        },
        {
          id: "outlineMode",
          label: t("outlineMode"),
          shortcut: "Ctrl+Shift+2",
          checked: !collapsed && sidebarMode === "outline",
          action: () => setSidebarMode("outline"),
        },
        {
          id: "searchMode",
          label: t("searchMode"),
          shortcut: "Ctrl+Shift+3",
          checked: !collapsed && sidebarMode === "search",
          action: () => setSidebarMode("search"),
        },
        {
          id: "toolbar",
          label: t("toolbar"),
          shortcut: "Ctrl+Alt+T",
          checked: toolbarVisible,
          action: toggleToolbar,
        },
        {
          id: "aiPanel",
          label: t("aiPanel"),
          shortcut: aiPanelShortcut,
          checked: aiPanelOpen,
          action: toggleAiPanel,
        },
        { id: "paneLayout", label:t("paneLayout"), shortcut:"Ctrl+Alt+L", action:()=>window.dispatchEvent(new Event("vialo-layout")) },
        { id: "source", label: t("toggleSource"), shortcut: "Ctrl+\\", checked: sourceMode && !splitPreview, action: toggleSource },
        {
          id: "split",
          label: t("splitPreview"),
          shortcut: "Ctrl+Shift+\\",
          checked: splitPreview,
          action: toggleSplitPreview,
        },
        {
          id: "focus",
          label: t("focusMode"),
          shortcut: "Ctrl+Shift+J",
          checked: focusMode,
          action: toggleFocusMode,
        },
        {
          id: "typewriter",
          label: t("typewriterMode"),
          shortcut: "Ctrl+Shift+Y",
          checked: typewriterMode,
          action: toggleTypewriterMode,
        },
        {
          id: "readOnly",
          label: t("readOnlyMode"),
          shortcut: "Ctrl+Shift+R",
          checked: readOnlyMode,
          action: toggleReadOnlyMode,
        },
        ...windowActions.map(({ label, shortcut }) => ({
          id: label, label: t(label), shortcut, checked: label === "toggleFullscreen" && fullscreen,
          action: () => runWindowAction(label),
        })),
        {
          id: "preferences",
          label: t("preferences"),
          shortcut: "Ctrl+,",
          action: () => useWorkspace.getState().setSettingsOpen(true),
        },
      ],
    },
    {
      id: "theme",
      label: menuLabel(t("menuTheme"), "T"),
      items: [
        { id: "system", label: t("themeSystem"), checked: theme === "system", action: () => void setTheme("system") },
        ...(["light", "dark"] as const).flatMap(mode => [
          { id: `sep-${mode}`, sep: true },
          ...palettes[mode].map(id => ({
            id,
            palette: { id, mode },
            label: t(`palette_${id}`),
            checked: theme === mode && selected[mode] === id,
            action: () => selectPalette(id, true),
          })),
        ]),
      ],
    },
    {
      id: "language",
      label: menuLabel(t("menuLanguage"), "L"),
      items: [
        ...languageChoices().map(id => ({
          id: "lang-" + id, label: localeNativeLabel(id), checked: locale === id, action: () => void setLocale(id),
        })),
      ],
    },
    {
      id: "help",
      label: menuLabel(t("menuHelp"), "H"),
      items: [
        {
          id: "guide",
          label: t("markdownGuide"),
          shortcut: "F1",
          action: openGuide,
        },
        { id: "sep-guide", sep: true },
        {
          id: "website",
          label: t("officialWebsite"),
          action: () => void api.openExternal(LINKS.website),
        },
        {
          id: "changelog",
          label: t("changelog"),
          action: () => void api.openExternal(LINKS.changelog),
        },
        {
          id: "github",
          label: t("github"),
          action: () => void api.openExternal(LINKS.github),
        },
        { id: "sep-help-tools", sep: true },
        {
          id: "shortcuts",
          label: t("keyboardShortcuts"),
          action: () => useWorkspace.getState().setShortcutsOpen(true),
        },
        {
          id: "check-updates",
          label: t("checkForUpdates"),
          action: () => void checkForUpdates(),
        },
        { id: "sep-help-about", sep: true },
        {
          id: "about",
          label: t("about"),
          action: () => useWorkspace.getState().setAboutOpen(true),
        },
      ],
    },
  ]

  return (
    <header className="menubar" ref={root}>
      <nav className="menubar-nav">
        {menus.map((menu) => (
          <div className={open === menu.id ? "menubar-item is-open" : "menubar-item"} key={menu.id}>
            <button
              aria-expanded={open === menu.id}
              onKeyDown={event => {
                if (!open && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
                  event.preventDefault()
                  setOpen(menu.id)
                  const last = event.key === "ArrowUp"
                  requestAnimationFrame(() => {
                    const items = root.current?.querySelectorAll<HTMLButtonElement>(".menubar-dropdown button:not(:disabled)")
                    items?.[last ? items.length - 1 : 0]?.focus()
                  })
                }
              }}
              onClick={() => setOpen((current) => (current === menu.id ? null : menu.id))}
              onMouseEnter={() => {
                if (open) setOpen(menu.id)
              }}
              type="button"
            >
              {menu.label}
            </button>
            {open === menu.id ? (
              <div className="menubar-dropdown" role="group" aria-label={menu.label}>
                {menu.id === "view" && <ZoomControls />}
                {menu.items.map((item) =>
                  item.sep ? (
                    <div className="menubar-sep" key={item.id} />
                  ) : (
                    <button
                      ref={item.id === "export" ? trigger : undefined}
                      aria-haspopup={item.id === "export" ? "menu" : undefined}
                      aria-expanded={item.id === "export" ? sub : undefined}
                      onMouseEnter={() => setSub(item.id === "export" && !isPlain(documentPath))}
                      disabled={(isPlain(documentPath) && markdownCommand(item.id)) || (readOnlyMode && requiresEditing(item.id)) || (guide && ["save", "saveAs", "readOnly"].includes(item.id))}
                      aria-pressed={item.checked}
                      className={item.checked ? "is-checked" : undefined}
                      key={item.id}
                      onClick={() => {
                        if (item.id === "export") return expandExports()
                        item.action?.()
                        setOpen(null)
                      }}
                      type="button"
                    >
                      <span className="menu-mark" aria-hidden="true">
                        {item.checked && <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
                          <path d="m3 8 3 3 7-7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>}
                      </span>
                      <span>{item.label}</span>
                      {item.shortcut ? <kbd>{shortcutText(item.shortcut)}</kbd> : null}
                      {item.palette && (
                        <span className="palette-sample menu-swatch" data-palette={item.palette.id}
                          data-mode={item.palette.mode} aria-hidden="true" />
                      )}
                    </button>
                  ),
                )}
              </div>
            ) : null}
            {menu.id === "file" && open === "file" && sub && (
              <div className="menubar-dropdown export-submenu" role="menu" aria-label={t("settingsExport")} ref={submenu}>
                {formats.map(id => (
                  <button key={id} role="menuitem" type="button" onClick={() => {
                    setOpen(null)
                    void runExport(id)
                  }}><span className="menu-mark" />{formatLabel(id)}</button>
                ))}
              </div>
            )}
          </div>
        ))}
      </nav>
      <IconTipButton style={{ marginInlineStart: "auto", color: fullscreen ? "var(--accent)" : undefined }}
        aria-pressed={fullscreen} aria-label={fullscreenLabel} placement="bottom"
        tip={fullscreenKey ? fullscreenLabel + " · " + fullscreenKey : fullscreenLabel}
        onClick={() => void runWindowAction("toggleFullscreen")}>
        <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d={fullscreen
            ? "M2 5.5h3.5V2M10.5 2v3.5H14M14 10.5h-3.5V14M5.5 14v-3.5H2"
            : "M2 5.5V2h3.5M10.5 2H14v3.5M14 10.5V14h-3.5M5.5 14H2v-3.5"} />
        </svg>
      </IconTipButton>
      <PinWindow />
    </header>
  )
}

function useFullscreen() {
  const [fullscreen, setFullscreen] = useState(false)
  useEffect(() => {
    let request = 0
    let timer: number
    async function read() {
      const current = ++request
      try {
        const value = await api.isFullscreen()
        if (current === request) setFullscreen(value)
      } catch {
        // Browser previews have no native window.
      }
    }
    // Native transitions may finish after the toggle command resolves.
    function resize() {
      window.clearTimeout(timer)
      timer = window.setTimeout(read, 100)
    }
    void read()
    window.addEventListener("vialo:fullscreen", read)
    window.addEventListener("focus", read)
    window.addEventListener("resize", resize)
    return () => {
      request++
      window.clearTimeout(timer)
      window.removeEventListener("vialo:fullscreen", read)
      window.removeEventListener("focus", read)
      window.removeEventListener("resize", resize)
    }
  }, [])
  return fullscreen
}

function PinWindow() {
  const [pinned, setPinned] = useState(false)
  const [pending, setPending] = useState(true)
  useEffect(() => {
    let live = true
    async function read() {
      try {
        const value = await api.isAlwaysOnTop()
        if (live) setPinned(value)
      } catch {
        // Some hosts cannot query the native window state.
      } finally {
        if (live) setPending(false)
      }
    }
    void read()
    return () => { live = false }
  }, [])

  async function toggle() {
    setPending(true)
    try {
      await api.setAlwaysOnTop(!pinned)
      setPinned(!pinned)
    } catch {
      useWorkspace.getState().setToast(t("commandFailed"))
    } finally {
      setPending(false)
    }
  }

  return (
    <IconTipButton style={{ color: pinned ? "var(--accent)" : undefined, background: "transparent" }} aria-pressed={pinned}
      disabled={pending} onClick={toggle} placement="bottom" tip={t(pinned ? "unpinWindow" : "pinWindow")}>
      <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
        <g transform="rotate(35 8 8)">
          <path d="M5 2h6M6 2v5l-2 2v1h8V9l-2-2V2M8 10v4" />
        </g>
      </svg>
    </IconTipButton>
  )
}
