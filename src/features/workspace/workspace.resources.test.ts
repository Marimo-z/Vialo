/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { api, type SavedNote } from "../../shared/api"
import { documents } from "../../shared/docs"
import { t } from "../../shared/i18n"
import { exportActivePdf } from "../export/pdfAction"
import { useWorkspace } from "./store"
import { histories } from "../editor/mirror"
import { handles } from "./panes"
import { closeTab, cycleLineEnding, exportActive, openTabFromNote, saveActive, saveActiveAs } from "./workspace"

vi.mock("../../shared/api", async importOriginal => {
  const actual = await importOriginal<typeof import("../../shared/api")>()
  return { ...actual, api: { ...actual.api, checkpointDraft: vi.fn(async () => {}) } }
})

const initial = useWorkspace.getState()
beforeEach(() => {
  useWorkspace.setState({ ...initial, root: "C:/old", autoSave: false, locale: "zh" })
  vi.spyOn(api, "setTitle").mockResolvedValue()
  vi.spyOn(api, "listDir").mockResolvedValue([])
})
afterEach(() => {
  for (const { id } of useWorkspace.getState().tabs) documents.remove(id)
  vi.restoreAllMocks()
})

it("releases shared history and cached copies after closing the last view", async () => {
  const id = openTabFromNote("C:/old/last.md", { text: "note", lineEnding: "lf" })
  const first = vi.fn(), second = vi.fn()
  handles.set(0, { forget: first } as unknown as import("../editor/bridge").EditorHandle)
  handles.set(1, { forget: second } as unknown as import("../editor/bridge").EditorHandle)
  histories.set(id, { generation: 0, value: null as never })
  try {
    await closeTab(id)
    expect(histories.has(id)).toBe(false)
    expect(first).toHaveBeenCalledWith(id)
    expect(second).toHaveBeenCalledWith(id)
  } finally {
    handles.clear()
    histories.delete(id)
  }
})

it("passes the source encoding on TXT writes and blocks viewer writes", async () => {
  const write = vi.spyOn(api, "writeNote").mockResolvedValue()
  const saveAs = vi.spyOn(api, "saveNoteAs").mockResolvedValue(null)
  const id = openTabFromNote("C:/old/n.txt", { text: "原文", lineEnding: "crlf", encoding: "gbk" })
  documents.setText(id, "新版")
  await saveActive()
  expect(write).toHaveBeenCalledWith("C:/old/n.txt", "新版", "crlf", "原文", false, false, "gbk")
  for (const ext of ["log", "JSON", "yaml", "yml", "ini"]) {
    openTabFromNote("C:/old/n." + ext, { text: "data", lineEnding: "lf" })
    await saveActive()
    expect(await saveActiveAs()).toBe(false)
  }
  expect(write).toHaveBeenCalledTimes(1)
  expect(saveAs).not.toHaveBeenCalled()
})

it.each([true, false])("exports outside the workspace without a second path check (reveal=%s)", async reveal => {
  useWorkspace.setState({ openExportFolder: reveal })
  openTabFromNote("C:/old/n.md", { text: "# Note", lineEnding: "lf" })
  const check = vi.spyOn(api, "revealPath").mockRejectedValue("outside")
  const html = vi.spyOn(api, "exportHtml").mockResolvedValue({ path: "D:/out/n.html", revealFailed: false })
  await exportActive()
  expect(html.mock.calls[0][5]).toBe(reveal ? "folder" : "none")
  expect(useWorkspace.getState().toast).toBe(t("exportDone"))
  const pdf = vi.spyOn(await import("../export/PdfPreview"), "previewPdf")
    .mockResolvedValue({ path: "D:/out/n.pdf", revealFailed: false })
  Object.defineProperty(document, "fonts", { configurable: true, value: { ready: Promise.resolve() } })
  await exportActivePdf()
  expect(useWorkspace.getState().toast).toBe(t("exportDone"))
  expect(pdf.mock.calls[0][3]).toBe(reveal ? "folder" : "none")
  expect(check).not.toHaveBeenCalled()
  expect(useWorkspace.getState().root).toBe("C:/old")
})

describe("workspace image workflows", () => {
  it("uses the written text and ending as baseline without discarding in-flight edits", async () => {
    const text = "![a](a/plot.png)\n![b](b/plot.png)"
    const id = openTabFromNote("C:/old/n.md", { text, lineEnding: "crlf" })
    let finish!: (note: SavedNote) => void
    const save = vi.spyOn(api, "saveNoteAs").mockImplementation(() => new Promise(resolve => { finish = resolve }))
    const pending = saveActiveAs()
    await vi.waitFor(() => expect(save).toHaveBeenCalledOnce())
    expect(save.mock.calls[0][0]).toMatchObject({ text, lineEnding: "crlf" })
    expect(save.mock.calls[0][0].images.map(edit => edit.source)).toEqual(["a/plot.png", "b/plot.png"])
    documents.setText(id, `编辑中\n${text.replace("a/plot.png", "changed.png")}`)
    cycleLineEnding()
    finish({ path: "C:/new/n.md", root: "C:/new", rootChanged: true, imagePaths: ["assets/plot.png", "assets/plot-2.png"] })
    expect(await pending).toBe(true)
    expect(documents.get(id)).toMatchObject({
      savedText: "![a](assets/plot.png)\n![b](assets/plot-2.png)", savedLineEnding: "crlf",
      text: "编辑中\n![a](changed.png)\n![b](assets/plot-2.png)", lineEnding: "lf",
    })
    expect(useWorkspace.getState().tabs[0].path).toBe("C:/new/n.md")
    expect(useWorkspace.getState().tabs[0].lineEnding).toBe("lf")
    expect(useWorkspace.getState().docGen[id]).toBe(1)
    expect(useWorkspace.getState().dirty[id]).toBe(true)
    expect(api.checkpointDraft).toHaveBeenCalledWith(id, {
      text: documents.get(id)!.text, encoding: "utf8", lineEnding: "lf", sourcePath: "C:/new/n.md",
    })
  })

  it("names the inaccessible resource, leaves the original open and does not report export success", async () => {
    const id = openTabFromNote("C:/old/n.md", { text: "# Old", lineEnding: "lf" })
    const text = "![](folder/missing.png)"
    documents.setText(id, text)
    const error = "image-resource\nmissing\nfolder/missing.png"
    vi.spyOn(api, "saveNoteAs").mockRejectedValue(error)
    expect(await saveActiveAs()).toBe(false)
    expect(documents.get(id)).toMatchObject({ text, savedText: "# Old" })
    expect(useWorkspace.getState().tabs[0].path).toBe("C:/old/n.md")
    expect(useWorkspace.getState().toast).toContain("folder/missing.png")
    const exporting = vi.spyOn(api, "exportHtml").mockRejectedValue(error)
    await exportActive()
    const [, html, , note, images] = exporting.mock.calls[0]
    expect(note).toBe("C:/old/n.md")
    expect(images.map(edit => [html.slice(edit.from, edit.to), edit.source])).toEqual([["assets/missing.png", "folder/missing.png"]])
    expect(useWorkspace.getState().toast).toContain("文件未写入: folder/missing.png")
  })
})

it("embeds local images from the current unsaved buffer only for the selected HTML format", async () => {
  const id = openTabFromNote("C:/old/n.md", { text: "# old", lineEnding: "lf" })
  documents.setText(id, "![draft](plot.png)")
  const html = vi.spyOn(api, "exportHtml").mockResolvedValue(null)
  vi.spyOn(api, "exposeImage").mockResolvedValue("C:/old/plot.png")
  vi.spyOn(api, "readBytes").mockResolvedValue({ base64: "AAAA", mime: "image/png", bytes: 3 })
  const { saveOptions } = await import("../export/formats")
  saveOptions("html", { embed: true, after: "file" })
  try {
    await exportActive(false)
    expect(html.mock.calls[0][1]).toContain("data:image/png;base64,AAAA")
    expect(html.mock.calls[0][4]).toEqual([])
    expect(html.mock.calls[0][5]).toBe("file")
    await exportActive(true)
    expect(html.mock.calls[1][4][0].source).toBe("plot.png")
    expect(documents.isDirty(id)).toBe(true)
  } finally { saveOptions("html") }
})
