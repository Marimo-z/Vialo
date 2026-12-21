/** @vitest-environment jsdom */
import { afterEach, expect, it, vi } from "vitest"
import { placeBubble, tipMarkHidden, tipShowDelayMs } from "./tipTiming"

afterEach(() => { vi.useRealTimers() })

it("delays the first hover and allows immediate handoff for a short time", () => {
  vi.useFakeTimers()
  expect(tipShowDelayMs()).toBe(400)
  tipMarkHidden()
  expect(tipShowDelayMs()).toBe(0)
  vi.advanceTimersByTime(500)
  expect(tipShowDelayMs()).toBe(400)
})

it("flips near top and bottom and keeps the arrow aligned at the window edges", () => {
  const left = placeBubble(new DOMRect(0, 0, 24, 24), "top", 150, 28)
  expect(left.bottom).toBe(true)
  expect(left.left).toBe(8)
  expect(left.left + 75 + left.shiftX).toBe(12)
  const right = placeBubble(new DOMRect(innerWidth - 24, innerHeight - 24, 24, 24), "bottom", 150, 28)
  expect(right.bottom).toBe(false)
  expect(right.left + 150).toBe(innerWidth - 8)
})
