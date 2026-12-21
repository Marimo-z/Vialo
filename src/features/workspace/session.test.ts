/** @vitest-environment jsdom */
import { afterEach, expect, it, vi } from "vitest"
import { api, type SessionPatch } from "../../shared/api"
import { configureSessionPersist, flushPersistSession, persistPreference, stopSessionPersist } from "./session"

afterEach(() => {
  stopSessionPersist()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

it("retries failed writes without an idle polling timer and stops after success", async () => {
  vi.useFakeTimers()
  const save = vi.spyOn(api, "saveSession").mockRejectedValueOnce(new Error("busy")).mockResolvedValue(undefined)
  configureSessionPersist(() => ({} as SessionPatch))
  persistPreference()
  persistPreference()
  await vi.advanceTimersByTimeAsync(450)
  expect(save).toHaveBeenCalledTimes(1)
  await vi.advanceTimersByTimeAsync(4000)
  expect(save).toHaveBeenCalledTimes(2)
  expect(vi.getTimerCount()).toBe(0)
})

it("includes changes made during an explicit flush and surfaces failures", async () => {
  let size = 14
  configureSessionPersist(() => ({ fontSize: size } as SessionPatch))
  const save = vi.spyOn(api, "saveSession").mockResolvedValue(undefined).mockImplementationOnce(async () => {
    size++
    persistPreference()
  })
  await flushPersistSession()
  expect(save.mock.calls.map(([patch]) => patch.fontSize)).toEqual([14, 15])
  save.mockRejectedValueOnce(new Error("disk full"))
  await expect(flushPersistSession()).rejects.toThrow("disk full")
})
