import { afterEach, expect, it, vi } from "vitest"
import { api } from "../../shared/api"
import { restoreOpenTabs } from "./restoreOpenTabs"

afterEach(() => { vi.restoreAllMocks() })

it("limits startup reads and preserves tab order across missing files", async () => {
  const open = vi.fn()
  let release!: () => void
  const first = new Promise<void>(resolve => { release = resolve })
  const read = vi.spyOn(api, "readNote").mockImplementation(async path => {
    if (path === "a") await first
    if (path === "b") throw new Error("missing")
    return { text: path, lineEnding: "lf" }
  })
  const task = restoreOpenTabs(["a", "b", "c", "d", "e"], () => false, open)
  expect(read).toHaveBeenCalledTimes(4)
  release()
  await task
  expect(open.mock.calls.map(([path]) => path)).toEqual(["a", "c", "d", "e"])
})

it("never reads snapshot-only tabs on startup", async () => {
  const read = vi.spyOn(api, "readNote").mockResolvedValue({ text: "", lineEnding: "lf" })
  await restoreOpenTabs(["one.md", "a.log", "b.JSON", "c.ini", "d.yaml", "e.yml", "two.txt"], () => false, vi.fn())
  expect(read.mock.calls.flat()).toEqual(["one.md", "two.txt"])
})

it("does not publish stale tabs after workspace teardown", async () => {
  vi.spyOn(api, "readNote").mockResolvedValue({ text: "", lineEnding: "lf" })
  let stopped = false
  const open = vi.fn()
  const task = restoreOpenTabs(["a"], () => stopped, open)
  stopped = true
  await task
  expect(open).not.toHaveBeenCalled()
})
