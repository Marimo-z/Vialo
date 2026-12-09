import { listen, type UnlistenFn } from "@tauri-apps/api/event"
import { api } from "../api"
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
  // -1 means "not locked yet" so early events from this call can bind the id.
  let activeId = -1
  let finished = false

  const accepts = (requestId: number) => {
    if (activeId < 0) activeId = requestId
    return activeId === requestId
  }

  const finish = (fn: () => void) => {
    if (finished) return
    finished = true
    fn()
  }

  unlistens.push(
    await listen<ChunkPayload>("ai-chunk", (event) => {
      if (!accepts(event.payload.requestId)) return
      handlers.onChunk(event.payload.text)
    }),
  )
  unlistens.push(
    await listen<DonePayload>("ai-done", (event) => {
      if (!accepts(event.payload.requestId)) return
      finish(() => handlers.onDone())
    }),
  )
  unlistens.push(
    await listen<ErrorPayload>("ai-error", (event) => {
      if (!accepts(event.payload.requestId)) return
      finish(() => handlers.onError(event.payload.message))
    }),
  )

  try {
    const requestId = await api.aiChatStream({
      messages,
      provider: provider ?? undefined,
    })
    if (activeId < 0) activeId = requestId
  } catch (error) {
    for (const unlisten of unlistens) unlisten()
    throw error
  }

  return {
    requestId: activeId,
    dispose: () => {
      for (const unlisten of unlistens) unlisten()
    },
  }
}

export async function cancelAiChat() {
  await api.aiCancel()
}
