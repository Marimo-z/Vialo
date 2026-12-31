/** @vitest-environment jsdom */
import { expect, it } from "vitest"
import { allowed, binding, commands, validateBindings } from "../../app/keybindings"
import { backup, prepareImport } from "./backup"
import { watchPreferences } from "./windowPreferences"
import { useGeneral, validatedGeneral } from "./general"

it("round trips the supported defaults and checks duplicate shortcuts before applying", () => {
  const defaults = Object.fromEntries(commands.map(c => [c.label, binding(c, {})]))
  expect(validateBindings(defaults)).toEqual(defaults)
  expect(() => validateBindings({ toggleFullscreen: "F1" })).toThrow()
  expect(validateBindings({ toggleFullscreen: "F1", markdownGuide: "" })).toBeTruthy()
  for (const key of ["A", "Alt+F4", "Ctrl+C", "Ctrl+Alt+0", "Alt+F"]) expect(allowed(key)).toBe(false)
})

it("excludes machine-specific paths, sessions and credentials from portable backups", () => {
  const data = JSON.parse(JSON.stringify(backup(false)))
  expect(data.general).not.toHaveProperty("folder")
  expect(data.general).not.toHaveProperty("tray")
  expect(data.options.docx).not.toHaveProperty("reference")
  expect(data.options.epub).not.toHaveProperty("cover")
  expect(data.preferences).not.toHaveProperty("tabs")
  expect(data.preferences).not.toHaveProperty("aiProviders")
  expect(prepareImport(JSON.stringify(data), false)).toBeTypeOf("function")
  expect(Object.keys(backup(true)).sort()).toEqual(["bindings", "version"])
})

it("rejects broken preferences and unknown commands before saving", () => {
  const data = JSON.parse(JSON.stringify(backup(false)))
  data.options.png.width = -1
  expect(() => prepareImport(JSON.stringify(data), false)).toThrow()
  expect(() => prepareImport('{"version":1,"bindings":{"unknown":"F3"}}', true)).toThrow()
  expect(() => validatedGeneral({ speed: 0 })).toThrow()
  expect(() => validatedGeneral({ startup: "other" })).toThrow()
})

it("limits custom scrolling to the editor and removes listeners when disposed", () => {
  const original = useGeneral.getState()
  document.body.innerHTML = '<div class="editor-host"><div class="cm-scroller"></div></div>'
  const pane = document.querySelector<HTMLElement>(".cm-scroller")!
  const wheel = () => new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: 40 })
  const dispose = watchPreferences(() => {})
  try {
    expect(pane.dispatchEvent(wheel())).toBe(true)
    useGeneral.setState({ speed: 150, reduceMotion: true })
    expect(document.documentElement.classList.contains("reduce-motion")).toBe(true)
    expect(document.body.dispatchEvent(wheel())).toBe(true)
    expect(pane.dispatchEvent(wheel())).toBe(false)
    expect(pane.scrollTop).toBe(60)
  } finally {
    useGeneral.setState(original)
    dispose()

  }
  expect(pane.dispatchEvent(wheel())).toBe(true)
  document.body.replaceChildren()
})
