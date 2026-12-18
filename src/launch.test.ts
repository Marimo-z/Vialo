/** @vitest-environment jsdom */
import { afterEach, expect, it, vi } from "vitest"
import { dismissLaunchScreen } from "./launch"

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  document.documentElement.removeAttribute("data-launch-at")
  document.body.replaceChildren()
})

function cover(reduced: boolean, shownAgoMs = 0) {
  vi.stubGlobal("matchMedia", () => ({ matches: reduced }))
  document.documentElement.dataset.launchAt = String(Date.now() - shownAgoMs)
  const screen = document.createElement("div")
  screen.id = "launch-screen"
  document.body.append(screen)
  return screen
}

it("hands off immediately with reduced motion once the minimum dwell elapses", () => {
  vi.useFakeTimers()
  const screen = cover(true, 0)
  dismissLaunchScreen()
  expect(screen.isConnected).toBe(true)
  vi.advanceTimersByTime(560)
  expect(screen.isConnected).toBe(false)
})

it("waits out the minimum dwell before fading on a fast boot", () => {
  vi.useFakeTimers()
  const screen = cover(false, 80)
  dismissLaunchScreen()
  expect(screen.classList.contains("is-leaving")).toBe(false)
  vi.advanceTimersByTime(479)
  expect(screen.classList.contains("is-leaving")).toBe(false)
  vi.advanceTimersByTime(1)
  expect(screen.classList.contains("is-leaving")).toBe(true)
  expect(screen.getAttribute("aria-hidden")).toBe("true")
  vi.advanceTimersByTime(340)
  expect(screen.isConnected).toBe(false)
})

it("survives effect replay and removes the cover even without transitionend", () => {
  vi.useFakeTimers()
  const screen = cover(false, 1000)
  dismissLaunchScreen()?.()
  dismissLaunchScreen()
  expect(screen.classList.contains("is-leaving")).toBe(true)
  expect(screen.getAttribute("aria-hidden")).toBe("true")
  vi.runAllTimers()
  expect(screen.isConnected).toBe(false)
})
