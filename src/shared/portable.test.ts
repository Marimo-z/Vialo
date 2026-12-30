/** @vitest-environment jsdom */
import { afterEach, expect, it, vi } from "vitest"

const invoke = vi.hoisted(() => vi.fn())
vi.mock("@tauri-apps/api/core", () => ({ invoke }))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
  invoke.mockReset()
  localStorage.clear()
})

it("keeps installed preferences local without contacting the portable store", async () => {
  const prefs = await import("./portable")
  await prefs.restorePortablePreferences()
  prefs.storePreference("vialo.zoom", "120")
  await prefs.flushPortablePreferences()
  expect(localStorage.getItem("vialo.zoom")).toBe("120")
  expect(invoke).not.toHaveBeenCalled()
})

it("restores only editor preferences and retries failed writes without exporting secrets", async () => {
  vi.stubGlobal("__VIALO_PORTABLE__", true)
  const prefs = await import("./portable")
  invoke.mockResolvedValueOnce({ "vialo.follow": "off", secret: "ignore me" })
  await prefs.restorePortablePreferences()
  expect(localStorage.getItem("vialo.follow")).toBe("off")
  expect(localStorage.getItem("secret")).toBeNull()
  localStorage.setItem("secret", "local only")
  prefs.storePreference("vialo.zoom", "110")
  prefs.storePreference("vialo.zoom", "120")
  invoke.mockRejectedValueOnce(new Error("portable-offline"))
  await expect(prefs.flushPortablePreferences()).rejects.toThrow("portable-offline")
  await prefs.flushPortablePreferences()
  await prefs.flushPortablePreferences()
  expect(invoke).toHaveBeenCalledTimes(3)
  expect(invoke).toHaveBeenLastCalledWith("portable_preferences", {
    update: { "vialo.follow": "off", "vialo.zoom": "120" },
  })
})
