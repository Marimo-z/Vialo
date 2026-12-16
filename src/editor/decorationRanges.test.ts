import { expect, it } from "vitest"
import { paintVisible, takeReplaces } from "./decorationRanges"

it("prefers the longest replacement at a shared start and ignores nested or empty spans", () => {
  const spans = [[2, 3], [2, 6], [4, 5], [6, 7], [9, 9]].map(([from, to]) => ({ from, to }))
  expect(takeReplaces(spans)).toEqual([spans[1], spans[3]])
})

it("matches pointwise coverage across gaps, overlapping styles and repeated class names", () => {
  const styles = Array.from({ length: 120 }, (_, i) => ({
    from: i * 17 % 113, to: i * 17 % 113 + i % 13, className: String(i % 5),
  }))
  const holes = takeReplaces(Array.from({ length: 24 }, (_, i) => ({ from: i * 6, to: i * 6 + i % 6 })))
  const pieces = paintVisible(styles, holes)
  for (let pos = 0; pos < 140; pos++) {
    const covers = (range: { from: number; to: number }) => range.from <= pos && pos < range.to
    const expected = holes.some(covers) ? [] : styles.filter(covers).map(s => s.className)
    const actual = pieces.filter(covers)
    expect(actual.length).toBeLessThanOrEqual(1)
    expect(new Set(actual[0]?.classes)).toEqual(new Set(expected))
  }
})
