import { useEffect, useRef, useState } from "react"
import { editorBridge } from "../editor/bridge"
import { currentLang, t } from "../i18n"
import { useWorkspace } from "../store"
import {
  exportActive,
  newUntitled,
  openFile,
  openFolder,
  openGlobalSearch,
  saveActive,
  saveActiveAs,
  setAutoSave,
  setContentWidth,
  setFontSize,
  setLocale,
  setTheme,
  toggleSidebar,
  toggleSource,
} from "../workspace"

type MenuId = "file" | "edit" | "paragraph" | "format" | "view" | "theme" | "language" | "help"

type MenuItem = {
  id: string
  label: string
  shortcut?: string
  action?: () => void
  checked?: boolean
}

function menuLabel(base: string, accelerator: string) {
  return currentLang() === "zh" ? `${base}(${accelerator})` : base
}

export function MenuBar() {
  const [open, setOpen] = useState<MenuId | null>(null)
  const root = useRef<HTMLElement>(null)
  const theme = useWorkspace((state) => state.theme)
  const collapsed = useWorkspace((state) => state.sidebarCollapsed)
  const sourceMode = useWorkspace((state) => state.tabs.find((tab) => tab.id === state.activeId)?.sourceMode ?? false)
  const toolbarVisible = useWorkspace((state) => state.toolbarVisible)
  const focusMode = useWorkspace((state) => state.focusMode)
  const typewriterMode = useWorkspace((state) => state.typewriterMode)
  const autoSave = useWorkspace((state) => state.autoSave)
  const locale = useWorkspace((state) => state.locale)
  const fontSize = useWorkspace((state) => state.fontSize)
  const contentWidth = useWorkspace((state) => state.contentWidth)

  useEffect(() => {
    if (!open) return
    const onPointer = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(null)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(null)
    }
    window.addEventListener("mousedown", onPointer)
    window.addEventListener("keydown", onKey)
    return () => {
      window.removeEventListener("mousedown", onPointer)
      window.removeEventListener("keydown", onKey)
    }
  }, [open])

  const menus: { id: MenuId; label: string; items: MenuItem[] }[] = [
    {
      id: "file",
      label: menuLabel(t("menuFile"), "F"),
      items: [
        { id: "new", label: t("newFile"), shortcut: "Ctrl+N", action: newUntitled },
        { id: "open", label: t("openFile"), shortcut: "Ctrl+O", action: () => void openFile() },
        { id: "folder", label: t("openFolder"), shortcut: "Ctrl+Shift+O", action: () => void openFolder() },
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
        { id: "export", label: t("exportHtml"), shortcut: "Ctrl+Shift+E", action: () => void exportActive() },
      ],
    },
    {
      id: "edit",
      label: menuLabel(t("menuEdit"), "E"),
      items: [
        { id: "find", label: t("find"), shortcut: "Ctrl+F", action: () => useWorkspace.getState().setFind(true, false) },
        { id: "replace", label: t("replace"), shortcut: "Ctrl+H", action: () => useWorkspace.getState().setFind(true, true) },
        { id: "global", label: t("globalSearch"), shortcut: "Ctrl+Shift+F", action: openGlobalSearch },
      ],
    },
    {
      id: "paragraph",
      label: menuLabel(t("menuParagraph"), "P"),
      items: [
        { id: "h1", label: t("heading1"), shortcut: "Ctrl+1", action: () => editorBridge.current?.heading(1) },
        { id: "h2", label: t("heading2"), shortcut: "Ctrl+2", action: () => editorBridge.current?.heading(2) },
        { id: "h3", label: t("heading3"), shortcut: "Ctrl+3", action: () => editorBridge.current?.heading(3) },
        { id: "quote", label: t("quote"), action: () => editorBridge.current?.quote() },
        { id: "bullet", label: t("bulletList"), action: () => editorBridge.current?.bullet() },
        { id: "ordered", label: t("orderedList"), action: () => editorBridge.current?.ordered() },
        { id: "task", label: t("taskList"), action: () => editorBridge.current?.task() },
        { id: "rule", label: t("horizontalRule"), action: () => editorBridge.current?.rule() },
      ],
    },
    {
      id: "format",
      label: menuLabel(t("menuFormat"), "O"),
      items: [
        { id: "bold", label: t("bold"), shortcut: "Ctrl+B", action: () => editorBridge.current?.bold() },
        { id: "italic", label: t("italic"), shortcut: "Ctrl+I", action: () => editorBridge.current?.italic() },
        { id: "strike", label: t("strike"), action: () => editorBridge.current?.strike() },
        { id: "code", label: t("inlineCode"), action: () => editorBridge.current?.code() },
        { id: "link", label: t("insertLink"), shortcut: "Ctrl+K", action: () => editorBridge.current?.link() },
      ],
    },
    {
      id: "view",
      label: menuLabel(t("menuView"), "V"),
      items: [
        { id: "sidebar", label: t("sidebar"), shortcut: "Ctrl+Shift+B", checked: !collapsed, action: toggleSidebar },
        {
          id: "toolbar",
          label: t("toolbar"),
          shortcut: "Ctrl+Shift+T",
          checked: toolbarVisible,
          action: () => useWorkspace.getState().setToolbarVisible(!useWorkspace.getState().toolbarVisible),
        },
        { id: "source", label: t("toggleSource"), shortcut: "Ctrl+\\", checked: sourceMode, action: toggleSource },
        {
          id: "focus",
          label: t("focusMode"),
          shortcut: "Ctrl+Shift+J",
          checked: focusMode,
          action: () => useWorkspace.getState().setFocusMode(!useWorkspace.getState().focusMode),
        },
        {
          id: "typewriter",
          label: t("typewriterMode"),
          shortcut: "Ctrl+Shift+Y",
          checked: typewriterMode,
          action: () => {
            const next = !useWorkspace.getState().typewriterMode
            useWorkspace.getState().setTypewriterMode(next)
            editorBridge.current?.setTypewriter(next)
          },
        },
        { id: "fs16", label: `${t("fontSize")} 16`, checked: fontSize === 16, action: () => void setFontSize(16) },
        { id: "fs19", label: `${t("fontSize")} 19`, checked: fontSize === 19, action: () => void setFontSize(19) },
        { id: "fs21", label: `${t("fontSize")} 21`, checked: fontSize === 21, action: () => void setFontSize(21) },
        { id: "fs24", label: `${t("fontSize")} 24`, checked: fontSize === 24, action: () => void setFontSize(24) },
        {
          id: "w-narrow",
          label: `${t("contentWidth")} · ${t("widthNarrow")}`,
          checked: contentWidth === "narrow",
          action: () => void setContentWidth("narrow"),
        },
        {
          id: "w-normal",
          label: `${t("contentWidth")} · ${t("widthNormal")}`,
          checked: contentWidth === "normal",
          action: () => void setContentWidth("normal"),
        },
        {
          id: "w-wide",
          label: `${t("contentWidth")} · ${t("widthWide")}`,
          checked: contentWidth === "wide",
          action: () => void setContentWidth("wide"),
        },
      ],
    },
    {
      id: "theme",
      label: menuLabel(t("menuTheme"), "T"),
      items: [
        { id: "system", label: t("themeSystem"), checked: theme === "system", action: () => void setTheme("system") },
        { id: "light", label: t("themeLight"), checked: theme === "light", action: () => void setTheme("light") },
        { id: "dark", label: t("themeDark"), checked: theme === "dark", action: () => void setTheme("dark") },
      ],
    },
    {
      id: "language",
      label: menuLabel(t("menuLanguage"), "L"),
      items: [
        { id: "lang-system", label: t("localeSystem"), checked: locale === "system", action: () => void setLocale("system") },
        { id: "lang-zh", label: t("localeZh"), checked: locale === "zh", action: () => void setLocale("zh") },
        { id: "lang-en", label: t("localeEn"), checked: locale === "en", action: () => void setLocale("en") },
      ],
    },
    {
      id: "help",
      label: menuLabel(t("menuHelp"), "H"),
      items: [
        {
          id: "about",
          label: t("about"),
          action: () => {
            useWorkspace.getState().setToast("Vialo 0.1.0")
            window.setTimeout(() => {
              if (useWorkspace.getState().toast === "Vialo 0.1.0") useWorkspace.getState().setToast(null)
            }, 2400)
          },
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
              onClick={() => setOpen((current) => (current === menu.id ? null : menu.id))}
              onMouseEnter={() => {
                if (open) setOpen(menu.id)
              }}
              type="button"
            >
              {menu.label}
            </button>
            {open === menu.id ? (
              <div className="menubar-dropdown">
                {menu.items.map((item) => (
                  <button
                    className={item.checked ? "is-checked" : undefined}
                    key={item.id}
                    onClick={() => {
                      item.action?.()
                      setOpen(null)
                    }}
                    type="button"
                  >
                    <span>
                      {item.checked ? "✓ " : ""}
                      {item.label}
                    </span>
                    {item.shortcut ? <kbd>{item.shortcut}</kbd> : null}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ))}
      </nav>
    </header>
  )
}
