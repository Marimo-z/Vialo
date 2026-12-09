import { afterEach, describe, expect, it, vi } from "vitest"
import { createSelfWriteGuard } from "./selfWrite"

describe("createSelfWriteGuard", () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it("suppresses remembered paths until the TTL elapses", () => {
    vi.useFakeTimers()
    vi.setSystemTime(1_000)
    const guard = createSelfWriteGuard(2_000, () => Date.now())

    guard.remember("C:\\Notes\\a.md")
    expect(guard.isOwn("C:/Notes/a.md")).toBe(true)
    expect(guard.filterExternal(["C:\\Notes\\a.md", "C:\\Notes\\b.md"])).toEqual(["C:\\Notes\\b.md"])

    vi.setSystemTime(3_500)
    expect(guard.isOwn("C:/Notes/a.md")).toBe(false)
    expect(guard.filterExternal(["C:\\Notes\\a.md"])).toEqual(["C:\\Notes\\a.md"])
  })
})
