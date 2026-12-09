import { useEffect } from "react"
import { t, type Key } from "../i18n"
import { useWorkspace } from "../store"

type ShortcutRow = { label: Key; shortcut: string }

type ShortcutGroup = { title: Key; rows: ShortcutRow[] }

const GROUPS: ShortcutGroup[] = [
  {
    title: "menuFile",
    rows: [
      { label: "newFile", shortcut: "Ctrl+N" },
      { label: "openFile", shortcut: "Ctrl+O" },
      { label: "openFolder", shortcut: "Ctrl+Shift+O" },
      { label: "save", shortcut: "Ctrl+S" },
      { label: "saveAs", shortcut: "Ctrl+Shift+S" },
      { label: "exportHtml", shortcut: "Ctrl+Shift+E" },
      { label: "preferences", shortcut: "Ctrl+," },
    ],
  },
  {
    title: "menuEdit",
    rows: [
      { label: "undo", shortcut: "Ctrl+Z" },
      { label: "redo", shortcut: "Ctrl+Y" },
      { label: "cut", shortcut: "Ctrl+X" },
      { label: "copy", shortcut: "Ctrl+C" },
      { label: "paste", shortcut: "Ctrl+V" },
      { label: "selectAll", shortcut: "Ctrl+A" },
      { label: "copyAsMarkdown", shortcut: "Ctrl+Shift+C" },
      { label: "pasteAsPlain", shortcut: "Ctrl+Shift+V" },
      { label: "moveLineUp", shortcut: "Alt+↑" },
      { label: "moveLineDown", shortcut: "Alt+↓" },
      { label: "find", shortcut: "Ctrl+F" },
      { label: "replace", shortcut: "Ctrl+H" },
      { label: "globalSearch", shortcut: "Ctrl+Shift+F" },
      { label: "quickOpen", shortcut: "Ctrl+P" },
      { label: "commandPalette", shortcut: "Ctrl+Shift+P" },
    ],
  },
  {
    title: "menuParagraph",
    rows: [
      { label: "heading1", shortcut: "Ctrl+1" },
      { label: "heading2", shortcut: "Ctrl+2" },
      { label: "heading3", shortcut: "Ctrl+3" },
      { label: "heading4", shortcut: "Ctrl+4" },
      { label: "heading5", shortcut: "Ctrl+5" },
      { label: "heading6", shortcut: "Ctrl+6" },
    ],
  },
  {
    title: "menuFormat",
    rows: [
      { label: "bold", shortcut: "Ctrl+B" },
      { label: "italic", shortcut: "Ctrl+I" },
      { label: "insertLink", shortcut: "Ctrl+K" },
      { label: "insertImage", shortcut: "Ctrl+Shift+I" },
      { label: "insertTable", shortcut: "Ctrl+T" },
      { label: "insertCodeBlock", shortcut: "Ctrl+Shift+K" },
      { label: "insertMathBlock", shortcut: "Ctrl+Shift+M" },
    ],
  },
  {
    title: "menuView",
    rows: [
      { label: "sidebar", shortcut: "Ctrl+Shift+B" },
      { label: "filesMode", shortcut: "Ctrl+Shift+1" },
      { label: "outlineMode", shortcut: "Ctrl+Shift+2" },
      { label: "searchMode", shortcut: "Ctrl+Shift+3" },
      { label: "toolbar", shortcut: "Ctrl+Shift+T" },
      { label: "aiPanel", shortcut: "Ctrl+Shift+A" },
      { label: "toggleSource", shortcut: "Ctrl+\\" },
      { label: "splitPreview", shortcut: "Ctrl+Shift+\\" },
      { label: "focusMode", shortcut: "Ctrl+Shift+J" },
      { label: "typewriterMode", shortcut: "Ctrl+Shift+Y" },
      { label: "readOnlyMode", shortcut: "Ctrl+Shift+R" },
    ],
  },
]

export function ShortcutsHelp() {
  const open = useWorkspace((state) => state.shortcutsOpen)
  const localeEpoch = useWorkspace((state) => state.localeEpoch)

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") useWorkspace.getState().setShortcutsOpen(false)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open])

  if (!open) return null
  void localeEpoch

  return (
    <div
      className="dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) useWorkspace.getState().setShortcutsOpen(false)
      }}
    >
      <div className="dialog shortcuts-dialog" role="dialog" aria-label={t("keyboardShortcuts")}>
        <div className="shortcuts-header">
          <h2>{t("keyboardShortcuts")}</h2>
          <button
            className="ghost"
            onClick={() => useWorkspace.getState().setShortcutsOpen(false)}
            type="button"
          >
            {t("close")}
          </button>
        </div>
        <div className="shortcuts-body">
          {GROUPS.map((group) => (
            <section className="shortcuts-group" key={group.title}>
              <h3>{t(group.title)}</h3>
              <ul>
                {group.rows.map((row) => (
                  <li key={row.label}>
                    <span>{t(row.label)}</span>
                    <kbd>{row.shortcut}</kbd>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </div>
  )
}
