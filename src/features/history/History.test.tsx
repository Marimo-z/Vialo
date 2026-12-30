/** @vitest-environment jsdom */
import { flushSync } from "react-dom"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { api } from "../../shared/api"
import { documents } from "../../shared/docs"
import { useWorkspace } from "../workspace/store"
import { saveActiveAs } from "../workspace/workspace"
import { History } from "./History"

vi.mock("../workspace/workspace", () => ({ saveActiveAs: vi.fn(), restoreVersion: vi.fn() }))

const id = "version-test"
const path = "note.md"
const empty = { named: [], times: [], text: null, limits: { days: 30, count: 50, mb: 500 } }
let root: Root
const button = (selector: string) => document.querySelector<HTMLButtonElement>(selector)!
const click = (selector: string) => flushSync(() => button(selector).click())

beforeEach(() => {
  root = createRoot(document.body.appendChild(document.createElement("div")))
  vi.spyOn(api, "history").mockResolvedValue(empty)
  vi.spyOn(api, "changeVersion").mockResolvedValue({ time: 1, duplicate: false })
  documents.create(id, "saved", "lf")
  useWorkspace.setState({ activeId: id })
})

afterEach(() => {
  root.unmount()
  documents.remove(id)
  useWorkspace.setState({ activeId: null })
  document.body.replaceChildren()
  vi.restoreAllMocks()
})

async function open(file?: string) {
  flushSync(() => root.render(<History id={id} path={file} current="saved" />))
  document.querySelector("dialog")!.showModal = function () { this.open = true }
  click(".history-trigger")
  await vi.waitFor(() => expect(button(".version-history header .tool-primary").disabled).toBe(false))
  click(".version-history header .tool-primary")
}

it("captures the click-time draft and preserves edits made while the version form is open", async () => {
  documents.setText(id, "unsaved")
  await open(path)
  documents.setText(id, "later")
  click(".history-version-form .tool-primary")
  await vi.waitFor(() => expect(api.changeVersion).toHaveBeenCalledWith(path, {
    kind: "create", title: expect.stringMatching(/.+/), description: "", text: "unsaved",
  }))
  expect(documents.get(id)).toMatchObject({ savedText: "saved", text: "later" })
  expect(documents.isDirty(id)).toBe(true)
})

it("does not create a version when Save As is cancelled", async () => {
  vi.mocked(saveActiveAs).mockResolvedValueOnce(false)
  await open()
  click(".history-version-form .tool-primary")
  await vi.waitFor(() => expect(button(".history-version-form .tool-primary").disabled).toBe(false))
  expect(saveActiveAs).toHaveBeenCalled()
  expect(api.changeVersion).not.toHaveBeenCalled()
})

it("selects a duplicate instead of creating a second named entry and requires deletion confirmation", async () => {
  const named = [{ time: 1, title: "review", description: "draft", size: 5 }]
  vi.mocked(api.history).mockResolvedValue({ ...empty, text: "saved", named, times: [2] })
  vi.mocked(api.changeVersion).mockResolvedValue({ time: 1, duplicate: true })
  await open(path)
  click(".history-version-form .tool-primary")
  await vi.waitFor(() => expect(document.querySelector(".history-notice")).toBeTruthy())
  expect(document.querySelector("details")?.open).toBe(false)
  click(".history-more summary")
  click(".history-more button:last-of-type")
  click(".history-version-form button[type=button]")
  expect(api.changeVersion).toHaveBeenCalledTimes(1)
  click(".history-more summary")
  click(".history-more button:last-of-type")
  click(".history-danger")
  expect(api.changeVersion).toHaveBeenLastCalledWith(path, { kind: "delete", time: 1 })
})

it("opens once, shows old to current, and ignores a late snapshot", async () => {
  vi.mocked(api.history).mockResolvedValue({ ...empty, times: [3, 2, 1], text: "old" })
  let release!: (s: string) => void
  vi.spyOn(api, "historyText").mockImplementationOnce(() => new Promise(resolve => { release = resolve }))
    .mockResolvedValueOnce("saved")
  flushSync(() => root.render(<History id={id} path={path} current="saved" />))
  document.querySelector("dialog")!.showModal = function () { this.open = true }
  click(".history-trigger")
  await vi.waitFor(() => expect(document.querySelector(".history-key")).toBeTruthy())
  expect(api.history).toHaveBeenCalledTimes(1)
  expect(document.querySelector("pre del")?.textContent).toBe("ol")
  expect(document.querySelector("pre ins")?.textContent).toBe("save")
  const inputs = document.querySelectorAll<HTMLInputElement>("aside input")
  flushSync(() => inputs[1].click())
  flushSync(() => inputs[2].click())
  await vi.waitFor(() => expect(document.querySelector("pre")?.textContent).toBe("saved"))
  release("late")
  await new Promise(resolve => setTimeout(resolve, 10))
  expect(document.querySelector("pre")?.textContent).toBe("saved")
  expect(document.querySelector(".history-key")).toBeNull()
})

it("reveals history metadata in batches without reading extra bodies",async()=>{
  vi.mocked(api.history).mockResolvedValue({...empty,times:Array.from({length:95},(_,i)=>2000-i),text:"old"})
  flushSync(()=>root.render(<History id={id} path={path} current="saved"/>))
  document.querySelector("dialog")!.showModal = function () { this.open = true }
  click(".history-trigger")
  await vi.waitFor(()=>expect(document.querySelectorAll('input[name="snapshot"]')).toHaveLength(40))
  click(".version-history aside details button")
  expect(document.querySelectorAll('input[name="snapshot"]')).toHaveLength(80)
  expect(api.history).toHaveBeenCalledOnce()
})
