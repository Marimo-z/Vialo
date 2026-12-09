import { useEffect, useMemo, useRef, useState } from "react"
import { t } from "../i18n"
import { baseName, noteTitle } from "../lib/paths"
import { useWorkspace } from "../store"
import {
  collectMarkdownFiles,
  exportActive,
  newUntitled,
  openFile,
  openFolder,
  openGlobalSearch,
  openPath,
  saveActive,
  saveActiveAs,
  setTheme,
  toggleAiPanel,
  toggleFocusMode,
  toggleSidebar,
  toggleSource,
  toggleSplitPreview,
  toggleToolbar,
  toggleTypewriterMode,
} from "../workspace"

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
  const open = useWorkspace((state) => state.paletteOpen)
  const mode = useWorkspace((state) => state.paletteMode)
  const root = useWorkspace((state) => state.root)
  const localeEpoch = useWorkspace((state) => state.localeEpoch)
  const commands = useMemo((): PaletteItem[] => {
    return [
      { id: "new", label: t("newFile"), shortcut: "Ctrl+N", run: () => newUntitled() },
      { id: "open", label: t("openFile"), shortcut: "Ctrl+O", run: () => void openFile() },
      { id: "folder", label: t("openFolder"), shortcut: "Ctrl+Shift+O", run: () => void openFolder() },
      { id: "save", label: t("save"), shortcut: "Ctrl+S", run: () => void saveActive() },
      { id: "saveAs", label: t("saveAs"), shortcut: "Ctrl+Shift+S", run: () => void saveActiveAs() },
      { id: "export", label: t("exportHtml"), shortcut: "Ctrl+Shift+E", run: () => void exportActive() },
      {
        id: "find",
        label: t("find"),
        shortcut: "Ctrl+F",
        run: () => useWorkspace.getState().setFind(true, false),
      },
      {
        id: "replace",
        label: t("replace"),
        shortcut: "Ctrl+H",
        run: () => useWorkspace.getState().setFind(true, true),
      },
      { id: "global", label: t("globalSearch"), shortcut: "Ctrl+Shift+F", run: openGlobalSearch },
      { id: "quickOpen", label: t("quickOpen"), shortcut: "Ctrl+P", run: () => useWorkspace.getState().setPaletteOpen(true, "files") },
      {
        id: "prefs",
        label: t("preferences"),
        shortcut: "Ctrl+,",
        run: () => useWorkspace.getState().setSettingsOpen(true),
      },
      { id: "sidebar", label: t("sidebar"), shortcut: "Ctrl+Shift+B", run: toggleSidebar },
      { id: "toolbar", label: t("toolbar"), shortcut: "Ctrl+Shift+T", run: toggleToolbar },
      { id: "aiPanel", label: t("aiPanel"), shortcut: "Ctrl+Shift+A", run: toggleAiPanel },
      {
        id: "aiSettings",
        label: `${t("settingsAi")} · ${t("preferences")}`,
        run: () => useWorkspace.getState().setSettingsOpen(true, "ai"),
      },
      { id: "source", label: t("toggleSource"), shortcut: "Ctrl+\\", run: toggleSource },
      { id: "split", label: t("splitPreview"), shortcut: "Ctrl+Shift+\\", run: toggleSplitPreview },
      { id: "focus", label: t("focusMode"), shortcut: "Ctrl+Shift+J", run: toggleFocusMode },
      { id: "typewriter", label: t("typewriterMode"), shortcut: "Ctrl+Shift+Y", run: toggleTypewriterMode },
      { id: "theme-system", label: `${t("menuTheme")} · ${t("themeSystem")}`, run: () => void setTheme("system") },
      { id: "theme-light", label: `${t("menuTheme")} · ${t("themeLight")}`, run: () => void setTheme("light") },
      { id: "theme-dark", label: `${t("menuTheme")} · ${t("themeDark")}`, run: () => void setTheme("dark") },
    ]
  }, [localeEpoch])
  const [query, setQuery] = useState("")
  const [index, setIndex] = useState(0)
  const [files, setFiles] = useState<{ name: string; path: string }[]>([])
  const [loading, setLoading] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    setQuery("")
    setIndex(0)
    window.setTimeout(() => input.current?.focus(), 0)
  }, [open, mode])

  useEffect(() => {
    if (!open || mode !== "files") return
    if (!root) {
      setFiles([])
      return
    }
    let cancelled = false
    setLoading(true)
    void collectMarkdownFiles(root)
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
  }, [open, mode, root])

  const items = useMemo(() => {
    if (mode === "commands") {
      return commands
        .map((item) => ({ item, points: score(query, `${item.label} ${item.detail ?? ""}`) }))
        .filter((entry) => entry.points > 0)
        .sort((a, b) => b.points - a.points || a.item.label.localeCompare(b.item.label))
        .map((entry) => entry.item)
    }
    return files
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
  }, [commands, files, mode, query])

  useEffect(() => {
    setIndex(0)
  }, [query, mode, items.length])

  if (!open) return null

  function close() {
    useWorkspace.getState().setPaletteOpen(false)
  }

  function run(item: PaletteItem) {
    close()
    void item.run()
  }

  const empty =
    mode === "files"
      ? !root
        ? t("paletteNoRoot")
        : loading
          ? t("loading")
          : t("paletteEmptyFiles")
      : t("paletteEmptyCommands")

  return (
    <div
      className="dialog-backdrop palette-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close()
      }}
    >
      <div className="palette" role="dialog">
        <div className="palette-tabs">
          <button
            className={mode === "files" ? "is-on" : undefined}
            onClick={() => useWorkspace.getState().setPaletteOpen(true, "files")}
            type="button"
          >
            {t("paletteFiles")}
            <kbd>Ctrl+P</kbd>
          </button>
          <button
            className={mode === "commands" ? "is-on" : undefined}
            onClick={() => useWorkspace.getState().setPaletteOpen(true, "commands")}
            type="button"
          >
            {t("paletteCommands")}
            <kbd>Ctrl+Shift+P</kbd>
          </button>
        </div>
        <input
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault()
              close()
              return
            }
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
          placeholder={mode === "files" ? t("palettePlaceholderFiles") : t("palettePlaceholderCommands")}
          ref={input}
          value={query}
        />
        <div className="palette-list">
          {items.length === 0 ? (
            <div className="palette-empty">{empty}</div>
          ) : (
            items.map((item, itemIndex) => (
              <button
                className={itemIndex === index ? "is-active" : undefined}
                key={item.id}
                onClick={() => run(item)}
                onMouseEnter={() => setIndex(itemIndex)}
                type="button"
              >
                <span className="palette-label">
                  <strong>{item.label}</strong>
                  {item.detail ? <small>{item.detail}</small> : null}
                </span>
                {item.shortcut ? <kbd>{item.shortcut}</kbd> : null}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
