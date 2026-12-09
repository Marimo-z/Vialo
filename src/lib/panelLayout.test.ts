import { expect, it } from "vitest"
import { panelLayout } from "./panelLayout"

it("keeps a usable writing column at the minimum desktop width with both panels at maximum", () => {
  const narrow = panelLayout(860, 480, 520)
  expect(860 - narrow.left - narrow.right - 8).toBeGreaterThanOrEqual(320)
  expect(narrow.left).toBeGreaterThanOrEqual(180)
  expect(narrow.right).toBeGreaterThanOrEqual(280)
  expect(panelLayout(1600, 480, 520)).toEqual({ left: 480, right: 520, leftMax: 480, rightMax: 520 })
})

it("does not reserve space for closed panels", () => {
  expect(panelLayout(860, null, 520).right).toBe(520)
  expect(panelLayout(860, 480, null).left).toBe(480)
  expect(panelLayout(860, null, null)).toMatchObject({ left: 0, right: 0 })
})
