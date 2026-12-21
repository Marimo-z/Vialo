import { describe, expect, it } from "vitest"
import { placeMenu } from "./placeMenu"

describe("placeMenu", () => {
  it("opens above when preferred and space allows", () => {
    Object.defineProperty(globalThis, "innerWidth", { configurable: true, value: 1280 })
    Object.defineProperty(globalThis, "innerHeight", { configurable: true, value: 800 })
    const result = placeMenu({ left: 40, top: 760, right: 68, bottom: 788, width: 28, height: 28 }, 200, 220, "above")
    expect(result.origin).toBe("bottom")
    expect(result.top + 220).toBeLessThanOrEqual(760)
    expect(result.top).toBeGreaterThanOrEqual(8)
  })

  it("clamps into the viewport", () => {
    Object.defineProperty(globalThis, "innerWidth", { configurable: true, value: 400 })
    Object.defineProperty(globalThis, "innerHeight", { configurable: true, value: 300 })
    const result = placeMenu({ left: 350, top: 20, right: 380, bottom: 48, width: 28, height: 28 }, 200, 160, "below")
    expect(result.left + 200).toBeLessThanOrEqual(400 - 8)
    expect(result.top).toBeGreaterThanOrEqual(8)
  })
})
