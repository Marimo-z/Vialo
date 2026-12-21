/** @vitest-environment jsdom */
import { afterEach, expect, it, vi } from "vitest"
import { applyTheme } from "../features/settings/appearance"
import { selectPalette } from "../features/settings/prefs"
import { buildSessionPatch } from "../features/workspace/session"
import { useWorkspace } from "../features/workspace/store"
import { restorePalettes } from "./index"

afterEach(() => {
  useWorkspace.setState(useWorkspace.getInitialState())
  vi.unstubAllGlobals()
  localStorage.clear()
})

it("restores old settings and rejects a palette from the wrong mode", () => {
  expect(restorePalettes()).toEqual({ light: "paper", dark: "dusk" })
  expect(restorePalettes({ light: "ink", dark: "ocean" })).toEqual({ light: "paper", dark: "ocean" })
})

it("remembers both system palettes and lets commands activate a specific theme", () => {
  let dark = false
  vi.stubGlobal("matchMedia", () => ({ matches: dark }))
  selectPalette("sage")
  selectPalette("ocean")
  expect(document.documentElement.dataset.palette).toBe("sage")
  expect(localStorage.getItem("vialo.boot.dark")).toBe("ocean")
  expect(buildSessionPatch(useWorkspace.getState(), {})).toMatchObject({
    theme: "system", palettes: { light: "sage", dark: "ocean" },
  })
  dark = true
  applyTheme("system")
  expect(document.documentElement.dataset.palette).toBe("ocean")
  selectPalette("pure", true)
  expect(useWorkspace.getState().theme).toBe("light")
  expect(document.documentElement.dataset.palette).toBe("pure")
})
