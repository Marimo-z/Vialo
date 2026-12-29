/** @vitest-environment jsdom */
import { StrictMode } from "react"
import { flushSync } from "react-dom"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { api } from "../shared/api"
import { useAiSession } from "../features/ai/session"
import { documents } from "../shared/docs"
import { t } from "../shared/i18n"
import { askDialog, useWorkspace } from "../features/workspace/store"
import { deleteEntry, newUntitled, openTabFromNote, prepareToQuit, startWorkspace } from "../features/workspace/workspace"
import { CommandPalette } from "./CommandPalette"
import { Prompt } from "../shared/ui/Prompt"
import { SettingsPanel } from "../features/settings/SettingsPanel"
import { ShortcutsHelp } from "./ShortcutsHelp"

const initial = useWorkspace.getState()
let root: Root
let opener: HTMLButtonElement
let stop: (() => void) | undefined

beforeEach(() => {
  useWorkspace.setState(initial)
  vi.spyOn(api, "setTitle").mockResolvedValue()
  opener = document.createElement("button")
  const host = document.createElement("div")
  document.body.append(opener, host)
  opener.focus()
  root = createRoot(host)
  flushSync(() => root.render(<StrictMode><Prompt /><SettingsPanel /><ShortcutsHelp /><CommandPalette /></StrictMode>))
})
afterEach(() => {
  stop?.()
  stop = undefined
  root.unmount()
  document.body.replaceChildren()
  for (const { id } of useWorkspace.getState().tabs) documents.remove(id)
  useWorkspace.setState(initial)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function key(key: string, init?: KeyboardEventInit) {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init })
  flushSync(() => document.activeElement!.dispatchEvent(event))
  return event
}
function openPalette() {
  flushSync(() => useWorkspace.getState().setPaletteOpen(true, "commands"))
  return document.querySelector<HTMLInputElement>('[role="combobox"]')!
}
function query(input: HTMLInputElement, text: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, text)
  flushSync(() => input.dispatchEvent(new Event("input", { bubbles: true })))
}
function installWorkspace() {
  vi.stubGlobal("matchMedia", () => ({ addEventListener() {}, removeEventListener() {} }))
  vi.spyOn(api, "loadSettings").mockImplementation(() => new Promise(() => {}))
  const files = vi.spyOn(api, "onFilesChanged").mockResolvedValue(() => {})
  vi.spyOn(api, "onCloseRequested").mockResolvedValue(() => {})
  vi.spyOn(api, "onOpenFiles").mockResolvedValue(() => {})
  stop = startWorkspace()
  return files.mock.calls[0][0]
}

it("names the prompt, wraps focus, submits exactly once and leaves a follow-up dialog intact", () => {
  const next = vi.fn()
  const resolve = vi.fn(() => useWorkspace.getState().setDialog({
    title: "Next", dismissAction: "stay", actions: [{ id: "stay", label: "Stay" }], resolve: next,
  }))
  flushSync(() => useWorkspace.getState().setDialog({
    title: "Rename", body: "New name", value: "old",
    actions: [{ id: "cancel", label: "Cancel" }, { id: "rename", label: "Rename", tone: "primary" }], resolve,
  }))
  const dialog = document.querySelector("form")!
  expect(dialog.getAttribute("role")).toBe("dialog")
  expect(dialog.getAttribute("aria-modal")).toBe("true")
  expect(document.getElementById(dialog.getAttribute("aria-labelledby")!)?.textContent).toBe("Rename")
  expect(document.getElementById(dialog.getAttribute("aria-describedby")!)?.textContent).toBe("New name")
  const input = dialog.querySelector("input")!
  const submit = dialog.querySelector<HTMLButtonElement>('[type="submit"]')!
  expect(document.activeElement).toBe(input)
  expect(key("Tab", { shiftKey: true }).defaultPrevented).toBe(true)
  expect(document.activeElement).toBe(submit)
  expect(key("Tab").defaultPrevented).toBe(true)
  expect(document.activeElement).toBe(input)
  opener.focus()
  expect(document.activeElement).toBe(input)
  input.value = "new"
  flushSync(() => submit.click())
  expect(resolve).toHaveBeenCalledExactlyOnceWith({ action: "rename", value: "new" })
  expect(document.activeElement?.textContent).toBe("Stay")
  key("Escape")
  expect(next).toHaveBeenCalledExactlyOnceWith({ action: "stay", value: "" })
  expect(document.activeElement).toBe(opener)
})

it("never guesses a confirmation: Escape cancels deletion and keeps an unsaved draft in its tab", async () => {
  const remove = vi.spyOn(api, "deletePath").mockResolvedValue()
  const deleting = flushSync(() => deleteEntry("note.md"))
  expect(document.activeElement?.textContent).toBe(t("cancel"))
  document.querySelector<HTMLButtonElement>("button.danger")!.focus()
  key("Escape")
  await deleting
  expect(remove).not.toHaveBeenCalled()
  newUntitled()
  const id = useWorkspace.getState().activeId!
  documents.setText(id, "保留这段草稿")
  const quitting = prepareToQuit()
  await vi.waitFor(() => expect(document.activeElement?.textContent).toBe(t("cancel")))
  key("Escape")
  expect(await quitting).toBe(false)
  expect(documents.get(id)?.text).toBe("保留这段草稿")
})

it.each(["changed", "missing"])("keeps live edits when Escape dismisses a %s-file warning", async (change) => {
  const path = "C:\\notes\\original.md"
  const id = openTabFromNote(path, { text: "original", lineEnding: "lf" })
  documents.setText(id, "my edits")
  const read = vi.spyOn(api, "readNote")
  if (change === "missing") read.mockRejectedValue(new Error("not found"))
  else read.mockResolvedValue({ text: "external edits", lineEnding: "lf" })
  const notify = installWorkspace()
  notify([path])
  const label = change === "missing" ? t("keepUntitled") : t("keepMine")
  await vi.waitFor(() => expect(document.activeElement?.textContent).toBe(label))
  key("Escape")
  await vi.waitFor(() => expect(useWorkspace.getState().tabs[0]?.path).toBe(change === "missing" ? null : path))
  expect(useWorkspace.getState().dialog).toBeNull()
  expect(documents.get(id)?.text).toBe("my edits")
})

it("keeps arrow/Enter navigation on the search field and transfers focus to and from shortcut help", () => {
  const input = openPalette()
  expect(document.activeElement).toBe(input)
  const options = document.querySelectorAll('[role="option"]')
  key("ArrowDown")
  expect(input.getAttribute("aria-activedescendant")).toBe(options[1].id)
  key("ArrowUp")
  expect(input.getAttribute("aria-activedescendant")).toBe(options[0].id)
  query(input, t("keyboardShortcuts"))
  key("Enter", { isComposing: true })
  expect(useWorkspace.getState().paletteOpen).toBe(true)
  key("Enter")
  const help = document.querySelector('[role="dialog"]')!
  const close = help.querySelector("button")!
  expect(help.getAttribute("aria-label")).toBe(t("keyboardShortcuts"))
  expect(document.activeElement).toBe(close)
  expect(key("Tab").defaultPrevented).toBe(true)
  expect(key("Tab", { shiftKey: true }).defaultPrevented).toBe(true)
  key("Escape")
  expect(document.activeElement).toBe(opener)
})

it("does not restore the old tab's launcher when a command creates a new tab", () => {
  newUntitled()
  const old = useWorkspace.getState().activeId
  const input = openPalette()
  const restore = vi.spyOn(opener, "focus")
  query(input, t("newFile"))
  key("Enter")
  expect(useWorkspace.getState().activeId).not.toBe(old)
  expect(restore).not.toHaveBeenCalled()
})

it("isolates modal shortcuts from workspace capture and keeps palette mode shortcuts local", () => {
  installWorkspace()
  const input = openPalette()
  key("p", { ctrlKey: true })
  expect(useWorkspace.getState().paletteMode).toBe("files")
  expect(document.activeElement).toBe(input)
  key("n", { ctrlKey: true })
  expect(useWorkspace.getState().tabs).toHaveLength(0)
  key("f", { ctrlKey: true })
  expect(useWorkspace.getState().findOpen).toBe(false)
  const first = document.querySelector<HTMLButtonElement>(".palette-tabs button")!
  expect(key("Tab").defaultPrevented).toBe(true)
  expect(document.activeElement).toBe(first)
  expect(key("Tab", { shiftKey: true }).defaultPrevented).toBe(true)
  expect(document.activeElement).toBe(input)
  first.focus()
  key("Escape")
  expect(useWorkspace.getState().paletteOpen).toBe(false)
  key("f", { ctrlKey: true })
  expect(useWorkspace.getState().findOpen).toBe(true)
})

it("gives nested model settings focus and dismisses only the innermost dialog", () => {
  const loaded = useAiSession.getState().loaded
  useAiSession.setState({ loaded: true })
  try {
    const input = openPalette()
    query(input, `${t("settingsAi")} · ${t("preferences")}`)
    key("Enter")
    const outer = document.querySelector(".settings-dialog")!
    expect(outer.contains(document.activeElement)).toBe(true)
    const add = outer.querySelector<HTMLButtonElement>(".settings-ai-block-head button")!
    add.focus()
    flushSync(() => add.click())
    const nested = outer.querySelector(".settings-ai-dialog")!
    expect(document.activeElement).toBe(nested.querySelector("select"))
    key("Escape")
    expect(outer.querySelector(".settings-ai-dialog")).toBeNull()
    expect(document.activeElement).toBe(add)
    key("Escape")
    expect(document.activeElement).toBe(opener)
  } finally {
    useAiSession.setState({ loaded })
  }
})

it("queues concurrent prompts and resolves each exactly once", async () => {
  const show = (title: string) => askDialog({ title, actions: [{ id: "cancel", label: "Cancel" }] })
  const first = flushSync(() => show("First"))
  const second = flushSync(() => show("Second"))
  expect(document.querySelector(".dialog h2")?.textContent).toBe("First")
  key("Escape")
  expect((await first).action).toBe("cancel")
  expect(document.querySelector(".dialog h2")?.textContent).toBe("Second")
  key("Escape")
  expect((await second).action).toBe("cancel")
  expect(useWorkspace.getState().dialog).toBeNull()
})

it("keeps font search and preview inside one picker and cancels without closing settings", () => {
  flushSync(() => useWorkspace.getState().setSettingsOpen(true, "appearance"))
  const trigger = document.querySelector<HTMLButtonElement>(".font-trigger")!
  expect(trigger.textContent).toBe(t("fontDefault"))
  expect(document.querySelector(".font-panel")).toBeNull()
  expect(document.querySelector("[data-search-hit]")).toBeNull()
  flushSync(() => trigger.click())
  const search = document.querySelector<HTMLInputElement>(".font-panel input")!
  expect(document.activeElement).toBe(search)
  const scrollbar = new MouseEvent("mousedown", { bubbles: true, cancelable: true })
  document.querySelector(".font-list")!.dispatchEvent(scrollbar)
  expect(scrollbar.defaultPrevented).toBe(true)
  expect(document.activeElement).toBe(search)
  key("ArrowDown")
  expect(document.querySelector(".font-list .is-active")?.textContent).toBe(t("fontSerif"))
  expect(useWorkspace.getState().editorFont).toBe("default")
  query(search, "no-such-font-12345")
  expect(document.querySelector(".font-empty")?.textContent).toBe(t("noMatches"))
  key("Enter")
  expect(useWorkspace.getState().editorFont).toBe("default")
  key("Escape")
  expect(document.querySelector(".font-panel")).toBeNull()
  expect(document.activeElement).toBe(trigger)
  expect(useWorkspace.getState().settingsOpen).toBe(true)
  key("Escape")
  expect(useWorkspace.getState().settingsOpen).toBe(false)
})
