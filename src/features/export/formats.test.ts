/** @vitest-environment jsdom */
import { afterEach, expect, it } from "vitest"
import { afterExport, formatLabel, formats, optionsFor, saveOptions } from "./formats"
import { buildExportDocument } from "./html"

afterEach(() => localStorage.removeItem("vialo.export.v1"))

it("provides distinct menu labels for all formats", () => {
  expect(new Set(formats.map(formatLabel)).size).toBe(13)
})

it("keeps each format independent and supports resetting just one", () => {
  saveOptions("docx", { toc: true, after: "file" })
  saveOptions("png", { paged: true, width: 1920 })
  expect(afterExport("docx", false)).toBe("file")
  expect(afterExport("pdf", true)).toBe("folder")
  expect(optionsFor("odt").toc).toBe(false)
  saveOptions("docx")
  expect(afterExport("docx", false)).toBe("none")
  expect(optionsFor("png")).toMatchObject({ width: 1920, paged: true })
})

it("recovers from malformed preferences and invalid page sizes", () => {
  localStorage.setItem("vialo.export.v1", "{")
  expect(optionsFor("pdf").paper).toBe("A4")
  localStorage.setItem("vialo.export.v1", JSON.stringify({pdf:{paper:"unknown",top:-1},png:{width:99999}}))
  expect(optionsFor("pdf")).toMatchObject({paper:"A4",top:10})
  expect(optionsFor("png").width).toBe(1440)
})

it("can preserve math source in unstyled HTML without changing styled output", async () => {
  const input = { title: "Math", markdown: "$x^2$", inlineMath:true, resolveImage:async(src:string) => ({src}) }
  const bare = await buildExportDocument({ ...input, bare:true, sourceMath:true })
  expect(bare.html).toContain("$x^2$")
  expect(bare.html).not.toContain("katex")
  expect(bare.html).not.toContain("<style>")
  const dark = await buildExportDocument({ ...input, dark:true })
  expect(dark.html).toContain("#1d2025")
  expect(dark.html).toContain("katex")
})
