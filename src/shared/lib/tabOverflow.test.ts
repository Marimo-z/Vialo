import { expect, it } from "vitest"
import { tabOverflowState } from "./tabOverflow"

it("reports neither edge when every tab fits", () => {
  expect(tabOverflowState(0, 400, 400)).toEqual({ left: false, right: false })
})

it("reports the trailing edge while scrolled to the start of a long rail", () => {
  expect(tabOverflowState(0, 240, 520)).toEqual({ left: false, right: true })
  expect(tabOverflowState(180, 240, 520)).toEqual({ left: true, right: true })
  expect(tabOverflowState(280, 240, 520)).toEqual({ left: true, right: false })
})
