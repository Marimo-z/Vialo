import { afterEach, expect, it, vi } from "vitest"
import type { Draft } from "../../shared/api"
import { DraftCheckpoints } from "./recovery"

afterEach(() => vi.useRealTimers())

it("takes a checkpoint during continuous input without requiring auto-save or a pause", async () => {
  vi.useFakeTimers()
  let text = ""
  const persist = vi.fn(async () => {})
  const journal = new DraftCheckpoints(() => ({ text, sourcePath: null, lineEnding: "lf" }), persist, vi.fn())
  for (const word of ["一", "二", "三", "四"]) {
    text += word
    journal.changed("note-a")
    await vi.advanceTimersByTimeAsync(200)
  }
  expect(persist).toHaveBeenCalledTimes(1)
  expect(persist).toHaveBeenCalledWith("note-a", { text, sourcePath: null, lineEnding: "lf" })
})

it("retires the backup after an in-flight checkpoint rather than resurrecting a saved draft", async () => {
  let draft: Draft | null = { text: "version", sourcePath: null, lineEnding: "lf" }
  let release!: () => void
  const persist = vi.fn(async (_id: string, value: Draft | null) => {
    if (value) await new Promise<void>(resolve => { release = resolve })
  })
  const journal = new DraftCheckpoints(() => draft, persist, vi.fn())
  const first = journal.flush("note-a")
  await Promise.resolve()
  draft = null
  journal.changed("note-a")
  const close = journal.flushPending()
  release()
  await Promise.all([first, close])
  expect(persist.mock.calls.map(call => call[1]?.text ?? null)).toEqual(["version", null])
})
