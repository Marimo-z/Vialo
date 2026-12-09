import { describe, expect, it } from "vitest"
import { parseHtmlImage } from "./livePreview"

describe("parseHtmlImage", () => {
  it("reads centered img tags", () => {
    expect(
      parseHtmlImage(`<p align="center">
  <img src="logo.svg" alt="Vialo" width="72" />
</p>`),
    ).toEqual({
      src: "logo.svg",
      alt: "Vialo",
      width: 72,
      center: true,
    })
  })
})
