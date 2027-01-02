import { create } from "zustand"
import { storePreference } from "../shared/portable"
import { windowActions } from "./windowActions"
import { workspaceShortcut, jumpShortcut, quickShortcut, commandsShortcut } from "../shared/lib/panelShortcuts"
import { aiPanelShortcut, reopenShortcut, replaceShortcut, sidebarShortcut } from "../shared/lib/panelShortcuts"
import { undoShortcut, redoHelp } from "../features/editor/historyShortcuts"
import { type Key } from "../shared/i18n"

type ShortcutRow = { label: Key; shortcut: string }

type ShortcutGroup = { title: Key; rows: ShortcutRow[] }

export const GROUPS: ShortcutGroup[] = [
  { title: "menuHelp", rows: [{ label: "markdownGuide", shortcut: "F1" }] },
  {
    title: "menuFile",
    rows: [
      { label: "closeCurrentTab", shortcut: "Ctrl+W" },
      { label: "newFile", shortcut: "Ctrl+N" },
      { label: "openFile", shortcut: "Ctrl+O" },
      { label: "reopenClosed", shortcut: reopenShortcut },
      { label: "openFolder", shortcut: "Ctrl+Shift+O" },
      { label: "save", shortcut: "Ctrl+S" },
      { label: "saveAs", shortcut: "Ctrl+Shift+S" },
      { label: "settingsExport", shortcut: "Ctrl+Shift+E" },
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
      { label: "foldSection", shortcut: "" },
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
      ...windowActions,
      {label:"paneSplit",shortcut:""},
      {label:"paneEqual",shortcut:""},
      {label:"paneMerge",shortcut:""},
      {label:"paneLayout",shortcut:"Ctrl+Alt+L"},
      {label:"paneNext",shortcut:"F6"},
      {label:"panePrev",shortcut:"Shift+F6"},
      {label:"paneMax",shortcut:"Ctrl+Alt+M"},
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

const storage = "vialo.bindings.v1"
const fixed = new Set(["undo","redo","cut","copy","paste","selectAll","moveLineUp","moveLineDown","hardBreak","zoomIn","zoomOut","zoomReset"])
export const commands = GROUPS.flatMap(group => group.rows).filter(row => !fixed.has(row.label))
export type Bindings = Partial<Record<Key,string>>
const canonical = (shortcut:string) => shortcut.replace("⇧⌘","Ctrl+Shift+").replace("⌥⌘","Ctrl+Alt+").replace("⌘","Ctrl+")
export const binding = (row: ShortcutRow, map: Bindings) => map[row.label] ?? canonical(row.shortcut)
export function stroke(e: KeyboardEvent) {
  if (e.isComposing || e.keyCode === 229 || e.getModifierState?.("AltGraph")) return ""
  const key = /^Key[A-Z]$/.test(e.code) && e.altKey ? e.code.slice(-1) : e.code === "Comma" ? "," : e.code === "Period" ? "." : e.code === "Semicolon" ? ";" : e.code === "Slash" ? "/" : /^Digit\d$/.test(e.code) ? e.code.slice(-1) : e.code === "Backslash" || e.key === "|" ? "\\" : e.key.toUpperCase()
  return (e.ctrlKey || e.metaKey ? "Ctrl+" : "") + (e.altKey ? "Alt+" : "") + (e.shiftKey ? "Shift+" : "") + key
}
export function allowed(key:string) {
  return !key || (/^(?:Ctrl\+(?:Alt\+)?(?:Shift\+)?|Alt\+(?:Shift\+)?)(?:[A-Z0-9,\\.;/]|F[1-9]|F1[0-2])$|^(?:Shift\+)?F(?:[1-9]|1[0-2])$/.test(key)
    && !/^Alt\+[FEPOVTLH]$/.test(key) && !["Ctrl+Z","Ctrl+Shift+Z","Ctrl+Y","Ctrl+X","Ctrl+C","Ctrl+V","Ctrl+A","Alt+F4","Ctrl+Alt+0","Ctrl+Enter","Ctrl+Alt+Shift+V"].includes(key))
}
export function validateBindings(input: unknown): Bindings {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw Error("bindings")
  const map: Bindings = {}
  for (const [id,key] of Object.entries(input)) {
    if (!commands.some(c=>c.label===id) || typeof key !== "string" || !allowed(key)) throw Error("binding")
    map[id as Key] = key
  }
  // Existing user assignments take precedence over newly introduced defaults.
  for(const row of commands) {
    if(row.shortcut && row.label.startsWith("pane") && map[row.label]===undefined && Object.values(map).includes(row.shortcut))
      map[row.label]=""
  }
  const keys = commands.map(row=>binding(row,map)).filter(Boolean)
  if (new Set(keys).size !== keys.length) throw Error("duplicate")
  return map
}
function load() {
  try { return validateBindings(JSON.parse(localStorage.getItem(storage) ?? "{}")) } catch { return {} }
}
export const useBindings = create(()=>({ map:load() }))
export function saveBindings(input:unknown) {
  const map = validateBindings(input)
  storePreference(storage,JSON.stringify(map))
  useBindings.setState({ map })
}
export function commandFor(event: KeyboardEvent) {
  const combo = stroke(event)
  const { map } = useBindings.getState()
  return combo ? commands.find(row => binding(row,map) === combo)?.label : undefined
}
export function useShortcut() {
  const map = useBindings(s=>s.map)
  return (shortcut:string,id?:Key) => {
    if(!shortcut)return id?map[id]??"":""
    const arrow = shortcut.endsWith("  ›")
    const row = commands.find(r=>r.shortcut === (arrow ? shortcut.slice(0,-3) : shortcut))
    const value = row ? map[row.label] ?? row.shortcut : shortcut
    return value + (arrow ? "  ›" : "")
  }
}
