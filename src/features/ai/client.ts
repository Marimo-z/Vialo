import { listen, type UnlistenFn } from "@tauri-apps/api/event"
import { api } from "../../shared/api"
import type { AiMessage, AiProvider } from "./types"

export type AiStreamHandlers = {
  onChunk: (text: string) => void
  onDone: () => void
  onError: (message: string) => void
}

type ChunkPayload = { requestId: number; text: string }
type DonePayload = { requestId: number }
type ErrorPayload = { requestId: number; message: string }

/** Start a streaming chat; returns the request id and a dispose function. */
export async function startAiChat(
  messages: AiMessage[],
  provider: AiProvider | null,
  handlers: AiStreamHandlers,
): Promise<{ requestId: number; dispose: () => void }> {
  const unlistens: UnlistenFn[] = []
  const queued: Array<{ id: number; deliver: () => void; terminal: boolean }> = []
  let requestId: number | undefined
  let disposed = false

  function dispose() {
    if (disposed) return
    disposed = true
    queued.length = 0
    for (const unlisten of unlistens) unlisten()
  }

  function receive(id: number, deliver: () => void, terminal = false) {
    if (disposed) return
    if (requestId === undefined) {
      queued.push({ id, deliver, terminal })
      return
    }
    if (id !== requestId) return
    if (terminal) dispose()
    deliver()
  }

  try {
    unlistens.push(await listen<ChunkPayload>("ai-chunk", ({ payload }) => {
      receive(payload.requestId, () => handlers.onChunk(payload.text))
    }))
    unlistens.push(await listen<DonePayload>("ai-done", ({ payload }) => {
      receive(payload.requestId, handlers.onDone, true)
    }))
    unlistens.push(await listen<ErrorPayload>("ai-error", ({ payload }) => {
      receive(payload.requestId, () => handlers.onError(payload.message), true)
    }))
    requestId = await api.aiChatStream({ messages, provider: provider ?? undefined })
    for (const event of queued.splice(0)) receive(event.id, event.deliver, event.terminal)
    return { requestId, dispose }
  } catch (error) {
    dispose()
    throw error
  }
}

export async function cancelAiChat(requestId: number) {
  await api.aiCancel(requestId)
}
