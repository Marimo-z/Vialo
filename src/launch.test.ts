/** @vitest-environment jsdom */
import { afterEach, expect, it, vi } from "vitest"
import { dismissLaunchScreen } from "./launch"

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  document.body.replaceChildren()
})

function cover(reduced: boolean) {
  vi.stubGlobal("matchMedia", () => ({ matches: reduced }))
  const screen = document.createElement("div")
  screen.id = "launch-screen"
  document.body.append(screen)
  return screen
}

it("hands off immediately with reduced motion", () => {
  const screen = cover(true)
  dismissLaunchScreen()
  expect(screen.isConnected).toBe(false)
})

it("survives effect replay and removes the cover even without transitionend", () => {
  vi.useFakeTimers()
  const screen = cover(false)
  dismissLaunchScreen()?.()
  dismissLaunchScreen()
  expect(screen.classList.contains("is-leaving")).toBe(true)
  expect(screen.getAttribute("aria-hidden")).toBe("true")
  vi.runAllTimers()
  expect(screen.isConnected).toBe(false)
})
