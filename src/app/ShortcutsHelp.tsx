import { workspaceShortcut, jumpShortcut, quickShortcut, commandsShortcut } from "../shared/lib/panelShortcuts"
import { aiPanelShortcut, reopenShortcut, replaceShortcut, sidebarShortcut } from "../shared/lib/panelShortcuts"
import { undoShortcut, redoHelp } from "../features/editor/historyShortcuts"
import { t, type Key } from "../shared/i18n"
import { useWorkspace } from "../features/workspace/store"
import { useDialogFocus } from "../shared/ui/useDialogFocus"

type ShortcutRow = { label: Key; shortcut: string }

type ShortcutGroup = { title: Key; rows: ShortcutRow[] }

const GROUPS: ShortcutGroup[] = [
  { title: "menuHelp", rows: [{ label: "markdownGuide", shortcut: "F1" }] },
  {
    title: "menuFile",
    rows: [
      { label: "newFile", shortcut: "Ctrl+N" },
      { label: "openFile", shortcut: "Ctrl+O" },
      { label: "reopenClosed", shortcut: reopenShortcut },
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
      { label: "aiInline", shortcut: "Ctrl+J" },
      { label: "undo", shortcut: undoShortcut },
      { label: "redo", shortcut: redoHelp },
      { label: "cut", shortcut: "Ctrl+X" },
      { label: "copy", shortcut: "Ctrl+C" },
      { label: "paste", shortcut: "Ctrl+V" },
      { label: "selectAll", shortcut: "Ctrl+A" },
      { label: "copyAsMarkdown", shortcut: "Ctrl+Shift+C" },
      { label: "pasteAsPlain", shortcut: "Ctrl+Shift+V" },
      { label: "moveLineUp", shortcut: "Alt+↑" },
      { label: "moveLineDown", shortcut: "Alt+↓" },
      { label: "find", shortcut: "Ctrl+F" },
      { label: "replace", shortcut: replaceShortcut },
      { label: "globalSearch", shortcut: "Ctrl+Shift+F" },
      { label: "quickOpen", shortcut: quickShortcut },
      { label: "spacesTitle", shortcut: workspaceShortcut },
      { label: "jumpLine", shortcut: jumpShortcut },
      { label: "commandPalette", shortcut: commandsShortcut },
    ],
  },
  {
    title: "menuParagraph",
    rows: [
      { label: "paragraph", shortcut: "Ctrl+0" },
      { label: "hardBreak", shortcut: "Shift+Enter" },
      { label: "orderedList", shortcut: "Ctrl+Shift+7" },
      { label: "bulletList", shortcut: "Ctrl+Shift+8" },
      { label: "taskList", shortcut: "Ctrl+Shift+9" },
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
      { label: "strike", shortcut: "Ctrl+Shift+X" },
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
      { label: "zoomIn", shortcut: "Ctrl+Alt++" },
      { label: "zoomOut", shortcut: "Ctrl+Alt+-" },
      { label: "zoomReset", shortcut: "Ctrl+Alt+0" },
      { label: "resetTextSize", shortcut: "Ctrl+Shift+0" },
      { label: "sidebar", shortcut: sidebarShortcut },
      { label: "filesMode", shortcut: "Ctrl+Shift+1" },
      { label: "outlineMode", shortcut: "Ctrl+Shift+2" },
      { label: "searchMode", shortcut: "Ctrl+Shift+3" },
      { label: "toolbar", shortcut: "Ctrl+Alt+T" },
      { label: "aiPanel", shortcut: aiPanelShortcut },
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

  const close = () => useWorkspace.getState().setShortcutsOpen(false)
  const dialog = useDialogFocus<HTMLDivElement>(open, close)

  if (!open) return null
  void localeEpoch

  return (
    <div
      className="dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target !== event.currentTarget) return
        event.preventDefault()
        close()
      }}
    >
      <div className="dialog shortcuts-dialog" role="dialog" aria-modal="true" aria-label={t("keyboardShortcuts")} ref={dialog} tabIndex={-1}>
        <div className="shortcuts-header">
          <h2>{t("keyboardShortcuts")}</h2>
          <button
            className="ghost"
            onClick={close}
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
