import { commandFor, useShortcut } from "./keybindings"
import { openExportMenu } from "../features/export/formats"
import { runWindowAction, windowActions } from "./windowActions"
import { workspaceShortcut, jumpShortcut, quickShortcut, commandsShortcut } from "../shared/lib/panelShortcuts"
import { jumpLine } from "../features/workspace/workspaceKeys"
import { pathStartsWith } from "../shared/lib/paths"
import { aiPanelShortcut, reopenShortcut, replaceShortcut, sidebarShortcut } from "../shared/lib/panelShortcuts"
import { isPlain, isViewer } from "../shared/textFiles"
import { markdownCommand } from "../features/editor/bridge"
import { undoShortcut, redoShortcut } from "../features/editor/historyShortcuts"
import { GUIDE_ID } from "./guide"
import { palettes } from "../themes"
import { selectPalette } from "../features/settings/prefs"
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react"
import { editorBridge, requiresEditing } from "../features/editor/bridge"
import { exportActivePdf, printActive } from "../features/export/pdfAction"
import { t } from "../shared/i18n"
import { baseName, noteTitle } from "../shared/lib/paths"
import { activeReadOnly, useWorkspace } from "../features/workspace/store"
import {
  collectMarkdownFiles,
  exportActive,
  newUntitled,
  openGuide,
  openFile,
  openRecent,
  reopenClosed,
  openFolder,
  openGlobalSearch,
  openPath,
  saveActive,
  saveActiveAs,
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
import { useDialogFocus } from "../shared/ui/useDialogFocus"

type PaletteItem = {
  id: string
  label: string
  detail?: string
  shortcut?: string
  run: () => void | Promise<void>
}

function score(query: string, text: string): number {
  const q = query.trim().toLowerCase()
  if (!q) return 1
  const hay = text.toLowerCase()
  if (hay === q) return 100
  if (hay.startsWith(q)) return 80
  if (hay.includes(q)) return 60
  let index = 0
  for (const char of q) {
    index = hay.indexOf(char, index)
    if (index < 0) return 0
    index += 1
  }
  return 20
}

export function CommandPalette() {
  const shortcutText = useShortcut()
  const open = useWorkspace((state) => state.paletteOpen)
  const mode = useWorkspace((state) => state.paletteMode)
  const root = useWorkspace((state) => state.root)
  const showImages = useWorkspace(state => state.showImages)
  const spaces = useWorkspace(state => state.spaces)
  const localeEpoch = useWorkspace((state) => state.localeEpoch)
  const commands = useMemo((): PaletteItem[] => {
    return [
      { id: "jumpLine", label: t("jumpLine"), shortcut: jumpShortcut, run: jumpLine },
      ...spaces.filter(space => space.pinned && space.root !== root &&
        !spaces.some(parent => parent.pinned && parent !== space && pathStartsWith(space.root, parent.root))).map(space => ({
        id: "workspace:" + space.id, label: t("spacesTitle") + " · " + baseName(space.root),
        detail: space.root, run: () => void openRecent(space.root),
      })),
      { id: "guide", label: t("markdownGuide"), shortcut: "F1", run: openGuide },
      { id: "new", label: t("newFile"), shortcut: "Ctrl+N", run: () => newUntitled() },
      { id: "open", label: t("openFile"), shortcut: "Ctrl+O", run: () => void openFile() },
      { id: "reopenClosed", label: t("reopenClosed"), shortcut: reopenShortcut, run: () => void reopenClosed() },
      { id: "folder", label: t("openFolder"), shortcut: "Ctrl+Shift+O", run: () => void openFolder() },
      { id: "save", label: t("save"), shortcut: "Ctrl+S", run: () => void saveActive() },
      { id: "saveAs", label: t("saveAs"), shortcut: "Ctrl+Shift+S", run: () => void saveActiveAs() },
      { id: "export", label: t("settingsExport"), shortcut: "Ctrl+Shift+E", run: openExportMenu },
      { id: "exportHtml", label: t("exportHtml"), run: () => void exportActive(false) },
      { id: "exportPdf", label: t("exportPdf"), run: exportActivePdf },
      { id: "printDocument", label: t("printDocument"), run: printActive },
      {
        id: "find",
        label: t("find"),
        shortcut: "Ctrl+F",
        run: () => useWorkspace.getState().setFind(true, false),
      },
      {
        id: "replace",
        label: t("replace"),
        shortcut: replaceShortcut,
        run: () => useWorkspace.getState().setFind(true, true),
      },
      { id: "global", label: t("globalSearch"), shortcut: "Ctrl+Shift+F", run: openGlobalSearch },
      { id: "quickOpen", label: t("quickOpen"), shortcut: quickShortcut, run: () => useWorkspace.getState().setPaletteOpen(true, "files") },
      {
        id: "prefs",
        label: t("preferences"),
        shortcut: "Ctrl+,",
        run: () => useWorkspace.getState().setSettingsOpen(true),
      },
      { id: "sidebar", label: t("sidebar"), shortcut: sidebarShortcut, run: toggleSidebar },
      { id: "toolbar", label: t("toolbar"), shortcut: "Ctrl+Alt+T", run: toggleToolbar },
      { id: "aiPanel", label: t("aiPanel"), shortcut: aiPanelShortcut, run: toggleAiPanel },
      {
        id: "aiSettings",
        label: `${t("settingsAi")} · ${t("preferences")}`,
        run: () => useWorkspace.getState().setSettingsOpen(true, "ai"),
      },
      { id: "source", label: t("toggleSource"), shortcut: "Ctrl+\\", run: toggleSource },
      { id:"paneLayout",label:t("paneLayout"),shortcut:"Ctrl+Alt+L",run:()=>window.dispatchEvent(new Event("vialo-layout")) },
      { id: "split", label: t("splitPreview"), shortcut: "Ctrl+Shift+\\", run: toggleSplitPreview },
      { id: "focus", label: t("focusMode"), shortcut: "Ctrl+Shift+J", run: toggleFocusMode },
      { id: "typewriter", label: t("typewriterMode"), shortcut: "Ctrl+Shift+Y", run: toggleTypewriterMode },
      { id: "readOnly", label: t("readOnlyMode"), shortcut: "Ctrl+Shift+R", run: toggleReadOnlyMode },
      ...windowActions.map(({ label, shortcut }) => ({
        id: label, label: t(label), shortcut, run: () => runWindowAction(label),
      })),
      { id: "undo", label: t("undo"), shortcut: undoShortcut, run: () => editorBridge.current?.undo() },
      { id: "redo", label: t("redo"), shortcut: redoShortcut, run: () => editorBridge.current?.redo() },
      { id: "cut", label: t("cut"), shortcut: "Ctrl+X", run: () => editorBridge.current?.cut() },
      { id: "copy", label: t("copy"), shortcut: "Ctrl+C", run: () => editorBridge.current?.copy() },
      { id: "paste", label: t("paste"), shortcut: "Ctrl+V", run: () => editorBridge.current?.paste() },
      { id: "selectAll", label: t("selectAll"), shortcut: "Ctrl+A", run: () => editorBridge.current?.selectAll() },
      { id: "copyMd", label: t("copyAsMarkdown"), shortcut: "Ctrl+Shift+C", run: () => editorBridge.current?.copyAsMarkdown() },
      { id: "pastePlain", label: t("pasteAsPlain"), shortcut: "Ctrl+Shift+V", run: () => editorBridge.current?.pasteAsPlain() },
      { id: "lineUp", label: t("moveLineUp"), shortcut: "Alt+↑", run: () => editorBridge.current?.moveLineUp() },
      { id: "lineDown", label: t("moveLineDown"), shortcut: "Alt+↓", run: () => editorBridge.current?.moveLineDown() },
      { id: "h1", label: t("heading1"), shortcut: "Ctrl+1", run: () => editorBridge.current?.heading(1) },
      { id: "h2", label: t("heading2"), shortcut: "Ctrl+2", run: () => editorBridge.current?.heading(2) },
      { id: "h3", label: t("heading3"), shortcut: "Ctrl+3", run: () => editorBridge.current?.heading(3) },
      { id: "h4", label: t("heading4"), shortcut: "Ctrl+4", run: () => editorBridge.current?.heading(4) },
      { id: "h5", label: t("heading5"), shortcut: "Ctrl+5", run: () => editorBridge.current?.heading(5) },
      { id: "h6", label: t("heading6"), shortcut: "Ctrl+6", run: () => editorBridge.current?.heading(6) },
      { id: "paragraph", label: t("paragraph"), shortcut: "Ctrl+0", run: () => editorBridge.current?.clearHeading() },
      { id: "quote", label: t("quote"), run: () => editorBridge.current?.quote() },
      { id: "bullet", label: t("bulletList"), shortcut: "Ctrl+Shift+8", run: () => editorBridge.current?.bullet() },
      { id: "ordered", label: t("orderedList"), shortcut: "Ctrl+Shift+7", run: () => editorBridge.current?.ordered() },
      { id: "task", label: t("taskList"), shortcut: "Ctrl+Shift+9", run: () => editorBridge.current?.task() },
      { id: "alertNote", label: `${t("alertBox")} · ${t("alertNote")}`, run: () => editorBridge.current?.alert("NOTE") },
      { id: "alertTip", label: `${t("alertBox")} · ${t("alertTip")}`, run: () => editorBridge.current?.alert("TIP") },
      { id: "alertImportant", label: `${t("alertBox")} · ${t("alertImportant")}`, run: () => editorBridge.current?.alert("IMPORTANT") },
      { id: "alertWarning", label: `${t("alertBox")} · ${t("alertWarning")}`, run: () => editorBridge.current?.alert("WARNING") },
      { id: "alertCaution", label: `${t("alertBox")} · ${t("alertCaution")}`, run: () => editorBridge.current?.alert("CAUTION") },
      { id: "rule", label: t("horizontalRule"), run: () => editorBridge.current?.rule() },
      { id: "bold", label: t("bold"), shortcut: "Ctrl+B", run: () => editorBridge.current?.bold() },
      { id: "italic", label: t("italic"), shortcut: "Ctrl+I", run: () => editorBridge.current?.italic() },
      { id: "strike", label: t("strike"), shortcut: "Ctrl+Shift+X", run: () => editorBridge.current?.strike() },
      { id: "code", label: t("inlineCode"), run: () => editorBridge.current?.code() },
      { id: "link", label: t("insertLink"), shortcut: "Ctrl+K", run: () => editorBridge.current?.link() },
      { id: "clearMarks", label: t("clearMarks"), run: () => editorBridge.current?.clearInlineMarks() },
      { id: "image", label: t("insertImage"), shortcut: "Ctrl+Shift+I", run: () => editorBridge.current?.pickImage() },
      { id: "table", label: t("insertTable"), shortcut: "Ctrl+T", run: () => editorBridge.current?.insertTable() },
      { id: "codeBlock", label: t("insertCodeBlock"), shortcut: "Ctrl+Shift+K", run: () => editorBridge.current?.insertCodeBlock() },
      { id: "mathBlock", label: t("insertMathBlock"), shortcut: "Ctrl+Shift+M", run: () => editorBridge.current?.insertMathBlock() },
      {
        id: "shortcuts",
        label: t("keyboardShortcuts"),
        run: () => useWorkspace.getState().setShortcutsOpen(true),
      },
      {
        id: "about",
        label: t("about"),
        run: () => useWorkspace.getState().setAboutOpen(true),
      },
      { id: "theme-system", label: `${t("menuTheme")} · ${t("themeSystem")}`, run: () => void setTheme("system") },
      { id: "theme-light", label: `${t("menuTheme")} · ${t("themeLight")}`, run: () => void setTheme("light") },
      { id: "theme-dark", label: `${t("menuTheme")} · ${t("themeDark")}`, run: () => void setTheme("dark") },
      ...[...palettes.light, ...palettes.dark].map(id => ({
        id: `theme-${id}`,
        label: `${t("menuTheme")} · ${t(`palette_${id}`)}`,
        run: () => selectPalette(id, true),
      })),
    ]
  }, [localeEpoch, spaces, root])
  const [query, setQuery] = useState("")
  const [index, setIndex] = useState(0)
  const [files, setFiles] = useState<{ name: string; path: string }[]>([])
  const [loading, setLoading] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const listId = useId()
  const dialog = useDialogFocus<HTMLDivElement>(open, close)

  useLayoutEffect(() => {
    if (!open) return
    setQuery("")
    setIndex(0)
    if (dialog.current?.contains(document.activeElement)) input.current?.focus()
  }, [dialog, open, mode])

  useEffect(() => {
    if (!open || mode !== "files") {
      setFiles([])
      setLoading(false)
      return
    }
    if (!root) {
      setFiles([])
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    setFiles([])
    void collectMarkdownFiles(root, true, showImages, () => cancelled)
      .then((notes) => {
        if (cancelled) return
        setFiles(notes)
        setLoading(false)
      })
      .catch(() => {
        if (cancelled) return
        setFiles([])
        setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [open, mode, root, showImages])

  const documentPath = useWorkspace(state => {
    const tab = state.tabs.find(item => item.id === state.activeId)
    return tab?.path ?? tab?.recoveredFrom
  })
  const guide = useWorkspace(state => state.activeId === GUIDE_ID) || isViewer(documentPath)
  const readOnly = useWorkspace(activeReadOnly)
  const items = useMemo(() => {
    if (mode !== "files") {
      return commands
        .filter(item => mode === "spaces" ? item.id.startsWith("workspace:") : !item.id.startsWith("workspace:"))
        .filter(item => item.id !== "jumpLine" || !!editorBridge.current?.view)
        .filter(item => !guide || !["save", "saveAs", "readOnly"].includes(item.id))
        .filter(item => !isPlain(documentPath) || !markdownCommand(item.id))
        .filter((item) => !readOnly || !requiresEditing(item.id))
        .map((item) => ({ item, points: score(query, `${item.label} ${item.detail ?? ""}`) }))
        .filter((entry) => entry.points > 0)
        .sort((a, b) => b.points - a.points || a.item.label.localeCompare(b.item.label))
        .map((entry) => entry.item)
    }
    // collectMarkdownFiles already sorts by name. Avoid creating thousands of
    // command callbacks when only the first page can be displayed.
    const candidates = query.trim() ? files : files.slice(0, 80)
    return candidates
      .map((file) => {
        const label = noteTitle(file.path, t("untitled"))
        const item: PaletteItem = {
          id: file.path,
          label,
          detail: baseName(file.path) === label ? file.path : `${baseName(file.path)} · ${file.path}`,
          run: () => void openPath(file.path),
        }
        return {
          item,
          points: score(query, `${label} ${file.name} ${file.path}`),
        }
      })
      .filter((entry) => entry.points > 0)
      .sort((a, b) => b.points - a.points || a.item.label.localeCompare(b.item.label))
      .slice(0, 80)
      .map((entry) => entry.item)
  }, [commands, files, mode, query, readOnly, guide, documentPath])

  useLayoutEffect(() => {
    setIndex(0)
  }, [query, mode, items.length])

  useLayoutEffect(() => {
    if (open) list.current?.children[index]?.scrollIntoView?.({ block: "nearest" })
  }, [index, open])

  if (!open) return null

  function close() {
    useWorkspace.getState().setPaletteOpen(false)
  }

  function run(item: PaletteItem) {
    close()
    void item.run()
  }

  function switchMode(next: "files" | "commands" | "spaces") {
    useWorkspace.getState().setPaletteOpen(true, next)
    input.current?.focus()
  }

  const empty =
    mode === "files"
      ? !root
        ? t("paletteNoRoot")
        : loading
          ? t("loading")
          : t("paletteEmptyFiles")
      : mode === "spaces" ? t("emptySpaces") : t("paletteEmptyCommands")

  return (
    <div
      className="dialog-backdrop palette-backdrop"
      onMouseDown={(event) => {
        if (event.target !== event.currentTarget) return
        event.preventDefault()
        close()
      }}
    >
      <div
        aria-label={mode === "spaces" ? t("spacesTitle") : mode === "files" ? t("quickOpen") : t("commandPalette")}
        aria-modal="true"
        className="palette"
        onKeyDown={(event) => {
          const command = commandFor(event.nativeEvent)
          if (command === "spacesTitle" || command === "commandPalette" || command === "quickOpen") {
            event.preventDefault()
            switchMode(command === "spacesTitle" ? "spaces" : command === "commandPalette" ? "commands" : "files")
          }
        }}
        ref={dialog}
        role="dialog"
        tabIndex={-1}
      >
        <div className="palette-tabs">
          <button
            className={mode === "files" ? "is-on" : undefined}
            aria-pressed={mode === "files"}
            onClick={() => switchMode("files")}
            type="button"
          >
            {t("paletteFiles")}
            <kbd>{shortcutText(quickShortcut)}</kbd>
          </button>
          <button
            className={mode === "commands" ? "is-on" : undefined}
            aria-pressed={mode === "commands"}
            onClick={() => switchMode("commands")}
            type="button"
          >
            {t("paletteCommands")}
            <kbd>{shortcutText(commandsShortcut)}</kbd>
          </button>
          <button type="button" className={mode === "spaces" ? "is-on" : undefined}
            aria-pressed={mode === "spaces"} onClick={() => switchMode("spaces")}>
            {t("spacesTitle")}<kbd>{shortcutText(workspaceShortcut)}</kbd>
          </button>
        </div>
        <input
          aria-activedescendant={items[index] ? `${listId}-${index}` : undefined}
          aria-autocomplete="list"
          aria-controls={listId}
          aria-expanded="true"
          aria-label={mode === "spaces" ? t("spacesTitle") : mode === "files" ? t("palettePlaceholderFiles") : t("palettePlaceholderCommands")}
          data-dialog-initial
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return
            if (event.key === "ArrowDown") {
              event.preventDefault()
              if (!items.length) return
              setIndex((current) => Math.min(items.length - 1, current + 1))
              return
            }
            if (event.key === "ArrowUp") {
              event.preventDefault()
              if (!items.length) return
              setIndex((current) => Math.max(0, current - 1))
              return
            }
            if (event.key === "Enter") {
              event.preventDefault()
              const item = items[index]
              if (item) run(item)
            }
          }}
          placeholder={mode === "spaces" ? t("spacesTitle") : mode === "files" ? t("palettePlaceholderFiles") : t("palettePlaceholderCommands")}
          ref={input}
          role="combobox"
          value={query}
        />
        <div aria-label={mode === "spaces" ? t("spacesTitle") : mode === "files" ? t("paletteFiles") : t("paletteCommands")} className="palette-list" id={listId} ref={list} role="listbox" onMouseDown={event => event.preventDefault()}>
          {items.length === 0 ? (
            <div className="palette-empty">{empty}</div>
          ) : (
            items.map((item, itemIndex) => (
              <button
                aria-selected={itemIndex === index}
                className={itemIndex === index ? "is-active" : undefined}
                id={`${listId}-${itemIndex}`}
                key={item.id}
                onClick={() => run(item)}
                onMouseEnter={() => setIndex(itemIndex)}
                role="option"
                tabIndex={-1}
                type="button"
              >
                <span className="palette-label">
                  <strong>{item.label}</strong>
                  {item.detail ? <small>{item.detail}</small> : null}
                </span>
                {item.shortcut ? <kbd>{shortcutText(item.shortcut)}</kbd> : null}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
