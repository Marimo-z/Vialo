import { documents, type Doc } from "../../shared/docs"
import { create } from "zustand"
import { api, errorMessage } from "../../shared/api"
import { cancelAiChat, startAiChat } from "./client"
import { resolveContext } from "./context"
import { sourceStatus, type AiSnapshot, type AiSource } from "./apply"
import { buildUserContent, CONTINUE_PROMPT, systemPromptFor } from "./prompts"
import {
  CONTEXT_CHAR_LIMIT,
  type AiConfig,
  type AiContextMode,
  type AiMessage,
  type AiMode,
  type AiPolishKind,
  type AiPrompts,
  type AiProvider,
  createProvider,
} from "./types"
import { t } from "../../shared/i18n"

// Only completed turns survive a tab switch. Closing a document releases its cache.
const conversations = new WeakMap<Doc, AiMessage[]>()

export function savedConversation(id?: string) {
  const doc = documents.get(id ?? null)
  return doc ? conversations.get(doc) ?? [] : []
}

type SendPayload = AiSnapshot & { prompt?: string; reviewedReferences?: string }

type AiRequest = {
  contextText: string
  typedInput?: string
  mode: AiMode
  contextMode: AiContextMode
  provider: AiProvider
  messages: AiMessage[]
  history: AiMessage[]
  user: AiMessage
  source?: AiSource
  truncated: boolean
  contextChars: number
}

type AiSessionState = {
  config: AiConfig
  loaded: boolean
  mode: AiMode
  contextMode: AiContextMode
  polishKind: AiPolishKind
  conversationId?: string
  messages: AiMessage[]
  draft: string
  input: string
  busy: boolean
  error: string | null
  truncated: boolean
  contextChars: number
  request: AiRequest | null
  chapter: AiSnapshot | null
  draftComplete: boolean
  stopping: boolean
  chatResult?: { content: string; source?: AiSource }
  loadConfig: () => Promise<void>
  saveConfig: (config: AiConfig) => Promise<void>
  setActiveProvider: (id: string) => Promise<void>
  upsertProvider: (provider: AiProvider) => Promise<void>
  removeProvider: (id: string) => Promise<void>
  setPrompts: (prompts: AiPrompts) => Promise<void>
  setMode: (mode: AiMode) => void
  setContextMode: (mode: AiContextMode) => void
  setInput: (input: string) => void
  clearChat: (id?: string) => void
  clearDraft: () => void
  stageChapter: (chapter: AiSnapshot) => void
  clearChapter: () => void
  send: (options: SendPayload) => Promise<void>
  retry: () => Promise<void>
  continueWriting: (options: SendPayload) => Promise<void>
  stop: () => Promise<void>
  runPolish: (kind: AiPolishKind, snapshot: AiSnapshot) => Promise<void>
}

function normalizeConfig(config: Partial<AiConfig> | null | undefined): AiConfig {
  return {
    providers: config?.providers ?? [],
    activeProviderId: config?.activeProviderId ?? null,
    prompts: config?.prompts ?? {},
  }
}

function activeProvider(config: AiConfig): AiProvider | null {
  if (!config.providers.length) return null
  return config.providers.find((item) => item.id === config.activeProviderId) ?? config.providers[0] ?? null
}

/** Same-vendor rows share Key / Base URL so multi-model setups stay in sync. */
function syncVendorSecrets(providers: AiProvider[], edited: AiProvider, previous?: AiProvider): AiProvider[] {
  const keyChanged = !previous || previous.apiKey !== edited.apiKey || previous.baseUrl !== edited.baseUrl
  if (!keyChanged || edited.preset === "custom") {
    return providers.map((item) => (item.id === edited.id ? edited : item))
  }
  return providers.map((item) => {
    if (item.id === edited.id) return edited
    if (item.preset === edited.preset) {
      return { ...item, apiKey: edited.apiKey, baseUrl: edited.baseUrl }
    }
    return item
  })
}

export function friendlyError(message: string): string {
  const lower = message.toLowerCase()
  if (lower.includes("401") || lower.includes("unauthorized") || lower.includes("invalid api key")) {
    return t("aiErrAuth")
  }
  if (lower.includes("429") || lower.includes("rate limit") || lower.includes("quota")) {
    return t("aiErrQuota")
  }
  if (lower.includes("failed to fetch") || lower.includes("error sending request") || lower.includes("timed out")) {
    return t("aiErrNetwork")
  }
  if (lower.startsWith("ai response ended before completion")) return t("aiIncomplete")
  return message
}

export const useAiSession = create<AiSessionState>((set, get) => ({
  config: { providers: [], activeProviderId: null, prompts: {} },
  loaded: false,
  mode: "chat",
  contextMode: "selection",
  polishKind: "polish",
  messages: [],
  draft: "",
  input: "",
  busy: false,
  error: null,
  truncated: false,
  contextChars: 0,
  request: null,
  chapter: null,
  draftComplete: false,
  stopping: false,
  async loadConfig() {
    const config = await api.loadAiConfig()
    set({ config: normalizeConfig(config), loaded: true })
  },
  async saveConfig(config) {
    const next = normalizeConfig(config)
    await api.saveAiConfig(next)
    set({ config: next })
  },
  async setActiveProvider(id) {
    await get().saveConfig({ ...get().config, activeProviderId: id })
  },
  async upsertProvider(provider) {
    const current = get().config
    const previous = current.providers.find((item) => item.id === provider.id)
    const providers = previous
      ? syncVendorSecrets(current.providers, provider, previous)
      : [...current.providers, provider]
    await get().saveConfig({
      ...current,
      providers,
      activeProviderId: current.activeProviderId ?? provider.id,
    })
  },
  async removeProvider(id) {
    const providers = get().config.providers.filter((item) => item.id !== id)
    await get().saveConfig({
      ...get().config,
      providers,
      activeProviderId:
        get().config.activeProviderId === id ? providers[0]?.id ?? null : get().config.activeProviderId,
    })
  },
  async setPrompts(prompts) {
    await get().saveConfig({ ...get().config, prompts })
  },
  setMode(mode) {
    if (get().busy || get().mode === mode) return
    set({ mode, error: null, chapter: mode === "polish" ? get().chapter : null })
  },
  setContextMode(contextMode) {
    if (!get().busy && !get().chapter) set({ contextMode })
  },
  setInput(input) {
    set({ input })
  },
  clearChat(id = get().conversationId) {
    if (get().busy) return
    const doc = documents.get(id ?? null)
    if (doc) conversations.delete(doc)
    if (get().conversationId !== id) return
    set({ messages: [], chatResult: undefined })
    if (get().request?.mode === "chat") {
      set({ draft: "", draftComplete: false, error: null, request: null, truncated: false, contextChars: 0 })
    }
  },
  clearDraft() {
    if (!get().busy) set({ draft: "", draftComplete: false, request: null, error: null })
  },
  stageChapter(chapter) {
    if (get().busy) return
    set({ chapter, mode: "polish", contextMode: "selection", draft: "", draftComplete: false,
      request: null, error: null, truncated: false, contextChars: 0 })
  },
  clearChapter() {
    if (!get().busy) set({ chapter: null })
  },
  async send(options) {
    await sendRequest(options)
  },
  async retry() {
    const { request, busy } = get()
    if (!request || busy) return
    const status = sourceStatus(request.source)
    if (request.source && (status === "other" || status === "stale" ||
        (status === "readonly" && request.mode === "polish"))) {
      set({ error: t("aiSourceUnavailable") })
      return
    }
    await runRequest(request)
  },
  async continueWriting(options) {
    if (get().busy) return
    set({ mode: "write", chapter: null, contextMode: options.selection.trim() ? "selection" : "document" })
    await sendRequest({ ...options, prompt: CONTINUE_PROMPT })
  },
  async stop() {
    const pending = activeStream
    if (!pending || get().stopping) return
    activeStream = null
    const request = get().request
    set({ stopping: true, draftComplete: false, error: t("aiIncomplete"),
      ...(request?.typedInput && !get().input ? { input: request.typedInput } : {}),
      ...(request?.mode === "chat" ? { messages: request.history } : {}) })
    try {
      const stream = await pending
      stream.dispose()
      await cancelAiChat(stream.requestId)
    } catch {
      // The request may have failed before a stream was opened.
    } finally {
      set({ busy: false, stopping: false })
    }
  },
  async runPolish(kind, snapshot) {
    if (get().busy) return
    set({ mode: "polish", polishKind: kind, contextMode: "selection",
      chapter: snapshot.source?.chapter ? snapshot : null })
    await sendRequest({ ...snapshot, prompt: "Please revise the text according to the system instruction." })
  },
}))

let activeStream: ReturnType<typeof startAiChat> | null = null

async function sendRequest(options: SendPayload) {
  const state = useAiSession.getState()
  if (state.busy) return
  const set = useAiSession.setState
  const provider = activeProvider(state.config)
  if (!provider) {
    set({ error: "no-provider" })
    return
  }

  const snapshot = state.chapter ?? options
  const prompt = (options.prompt ?? state.input).trim() ||
    (state.mode === "polish" ? "Please revise the text." : "")
  if (!prompt) return

  if (state.mode === "polish") {
    if (!snapshot.source?.range || !snapshot.selection.trim()) {
      set({ error: t("aiNoSelection") })
      return
    }
    if (snapshot.selection.length > CONTEXT_CHAR_LIMIT) {
      set({ error: t("aiSectionTooLong") })
      return
    }
    const status = sourceStatus(snapshot.source)
    if (status !== "ready") {
      set({ error: t(status === "readonly" ? "aiReadOnlyTarget" : status === "other" ? "aiSwitchToSource" : "aiSourceUnavailable") })
      return
    }
  }

  const contextMode = state.mode === "polish" ? "selection" : state.contextMode
  const effective = resolveContext({ ...snapshot, contextMode })
  if (options.reviewedReferences !== undefined) {
    if (state.mode === "polish" || !options.reviewedReferences.trim() || options.reviewedReferences.length > CONTEXT_CHAR_LIMIT) return
    effective.mode = "document"
    effective.text = options.reviewedReferences
    effective.chars = options.reviewedReferences.length
    effective.missingSelection = false
    effective.truncated = false
  }
  if (effective.missingSelection) {
    set({ error: t(contextMode === "selection" ? "aiNoSelection" : "aiSectionEmpty") })
    return
  }
  const user: AiMessage = {
    role: "user",
    content: buildUserContent({
      prompt,
      references: options.reviewedReferences !== undefined,
      contextMode: effective.mode,
      selection: state.mode === "polish" ? snapshot.selection : effective.text,
      document: effective.text,
      truncated: effective.truncated,
    }),
  }
  const history = state.mode === "chat" ? savedConversation(snapshot.source?.id) : []
  // Keep complete turns, newest first in the budget, chronological on the wire.
  let start = history.length
  let budget = CONTEXT_CHAR_LIMIT
  while (start >= 2) {
    budget -= history[start - 1].content.length + history[start - 2].content.length
    if (budget < 0) break
    start -= 2
  }
  await runRequest({
    contextText: state.mode === "polish" ? snapshot.selection : effective.text,
    typedInput: options.prompt == null ? state.input : undefined,
    mode: state.mode,
    contextMode: effective.mode,
    provider,
    messages: [
      {
        role: "system",
        content: systemPromptFor(state.mode, state.polishKind, state.config.prompts) +
          (snapshot.source?.chapter ? "\nRevise only the supplied section body. Do not add the section heading." : ""),
      },
      ...(options.reviewedReferences !== undefined ? [] : history.slice(start)), user,
    ],
    history, user: { role: "user", content: prompt }, source: snapshot.source,
    truncated: effective.truncated,
    contextChars: state.mode === "polish" ? snapshot.selection.length : effective.chars,
  })
}

async function runRequest(request: AiRequest) {
  const set = useAiSession.setState
  const typed = request.typedInput
  const clearInput = typed !== undefined && useAiSession.getState().input === typed
  set({
    ...(clearInput ? { input: "" } : {}),
    request, busy: true, error: null, draft: "", draftComplete: false,
    truncated: request.truncated, contextChars: request.contextChars,
    ...(request.mode === "chat" ? { conversationId: request.source?.id, messages: [...request.history, request.user], chatResult: undefined } : {}),
  })
  function fail(error: string) {
    set({
      busy: false, error,
      ...(typed && !useAiSession.getState().input ? { input: typed } : {}),
      ...(request.mode === "chat" ? { messages: request.history } : {}),
    })
  }
  let assistant = ""
  let frame = 0
  const pending = startAiChat(request.messages, request.provider, {
    onChunk(text) {
      if (activeStream !== pending) return
      assistant += text
      if (!frame) frame = requestAnimationFrame(() => {
        frame = 0
        if (activeStream === pending) set({ draft: assistant })
      })
    },
    onDone() {
      if (activeStream !== pending) return
      activeStream = null
      cancelAnimationFrame(frame)
      if (!assistant.trim()) {
        fail(t("aiEmptyResult"))
      } else if (request.mode === "chat") {
        const messages: AiMessage[] = [...request.history, request.user, { role: "assistant", content: assistant }]
        const doc = documents.get(request.source?.id ?? null)
        if (doc) conversations.set(doc, messages)
        set({
          busy: false, draft: "", chatResult: { content: assistant, source: request.source },
          messages,
        })
      } else {
        set({ busy: false, draft: assistant, draftComplete: true })
      }
    },
    onError(message) {
      if (activeStream !== pending) return
      activeStream = null
      cancelAnimationFrame(frame)
      set({ draft: assistant })
      fail(friendlyError(message))
    },
  })
  activeStream = pending
  try {
    await pending
  } catch (error) {
    if (activeStream !== pending) return
    activeStream = null
    fail(friendlyError(errorMessage(error)))
  }
}

export function getActiveProvider(): AiProvider | null {
  return activeProvider(useAiSession.getState().config)
}

export { createProvider }
