/** @vitest-environment jsdom */
import { afterEach, expect, it, vi } from "vitest"
import { saveBindings } from "../../app/keybindings"
import { api } from "../../shared/api"
import * as commands from "./workspace"
import { handleWorkspaceKey } from "./workspaceKeys"

function press(key: string, options: KeyboardEventInit = {}) {
  const event = new KeyboardEvent("keydown", { key, cancelable: true, ...options })
  handleWorkspaceKey(event, commands)
  return event.defaultPrevented
}

afterEach(() => {
  vi.restoreAllMocks()
  document.body.replaceChildren()
})

it("toggles full screen once per F11 press and opens developer tools with Shift+F12", () => {
  const fullscreen = vi.spyOn(api, "toggleFullscreen").mockResolvedValue()
  const devtools = vi.spyOn(api, "openDevtools").mockResolvedValue()
  expect(press("F11")).toBe(true)
  expect(press("F11", { repeat: true })).toBe(true)
  expect(press("F12", { shiftKey: true })).toBe(true)
  expect(press("F12", { shiftKey: true, repeat: true })).toBe(true)
  expect(fullscreen).toHaveBeenCalledTimes(1)
  expect(devtools).toHaveBeenCalledTimes(1)
})

it("leaves other key combinations, IME input and modal dialogs alone", () => {
  expect(press("F11", { shiftKey: true })).toBe(false)
  expect(press("F12")).toBe(false)
  expect(press("F12", { shiftKey: true, altKey: true })).toBe(false)
  expect(press("F11", { isComposing: true })).toBe(false)
  document.body.appendChild(document.createElement("dialog")).open = true
  expect(press("F11")).toBe(false)
  expect(press("F12", { shiftKey: true })).toBe(false)
})

it("opens the format menu once instead of saving HTML on Ctrl+Shift+E", () => {
  const show = vi.fn()
  window.addEventListener("vialo-export-menu", show)
  try {
    expect(press("e", { ctrlKey: true, shiftKey: true })).toBe(true)
    expect(press("e", { ctrlKey: true, shiftKey: true, repeat: true })).toBe(true)
    expect(show).toHaveBeenCalledTimes(1)
  } finally {
    window.removeEventListener("vialo-export-menu", show)
  }
})

it("switches shortcuts immediately and ignores the old binding and IME events", () => {
  const fullscreen = vi.spyOn(api, "toggleFullscreen").mockResolvedValue()
  try {
    saveBindings({ toggleFullscreen: "F9" })
    expect(press("F11")).toBe(false)
    expect(press("F9", { isComposing: true })).toBe(false)
    expect(press("F9")).toBe(true)
    saveBindings({ toggleFullscreen: "" })
    expect(press("F9")).toBe(false)
    expect(fullscreen).toHaveBeenCalledTimes(1)
  } finally {
    saveBindings({})
  }
})
