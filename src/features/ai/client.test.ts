import { beforeEach, expect, it, vi } from "vitest"
import { api } from "../../shared/api"
import { startAiChat } from "./client"

type Payload = { requestId: number; text?: string; message?: string }

const events = vi.hoisted(() => ({
  listeners: new Map<string, (event: { payload: Payload }) => void>(),
  unlisten: vi.fn(),
}))
vi.mock("@tauri-apps/api/event", () => ({
  listen: async (name: string, listener: (event: { payload: Payload }) => void) => {
    events.listeners.set(name, listener)
    return () => {
      events.unlisten(name)
      events.listeners.delete(name)
    }
  },
}))

beforeEach(() => {
  events.listeners.clear()
  events.unlisten.mockClear()
  vi.restoreAllMocks()
})

it("uses the server request ID to replay early events and releases listeners on completion", async () => {
  vi.spyOn(api, "aiChatStream").mockImplementation(async () => {
    events.listeners.get("ai-chunk")!({ payload: { requestId: 19, text: "old" } })
    events.listeners.get("ai-done")!({ payload: { requestId: 19 } })
    events.listeners.get("ai-chunk")!({ payload: { requestId: 20, text: "first" } })
    return 20
  })
  const onChunk = vi.fn()
  const onDone = vi.fn()
  const onError = vi.fn()
  const running = await startAiChat([], null, { onChunk, onDone, onError })
  expect(running.requestId).toBe(20)
  expect(onChunk.mock.calls).toEqual([["first"]])
  const lateChunk = events.listeners.get("ai-chunk")!
  const done = events.listeners.get("ai-done")!
  done({ payload: { requestId: 20 } })
  lateChunk({ payload: { requestId: 20, text: "late" } })
  done({ payload: { requestId: 20 } })
  running.dispose()
  expect(onChunk).toHaveBeenCalledOnce()
  expect(onDone).toHaveBeenCalledOnce()
  expect(onError).not.toHaveBeenCalled()
  expect(events.unlisten).toHaveBeenCalledTimes(3)
})

it("releases listeners when the stream cannot start", async () => {
  vi.spyOn(api, "aiChatStream").mockRejectedValue(new Error("invalid provider"))
  const handlers = { onChunk: vi.fn(), onDone: vi.fn(), onError: vi.fn() }
  await expect(startAiChat([], null, handlers)).rejects.toThrow("invalid provider")
  expect(events.listeners.size).toBe(0)
})
