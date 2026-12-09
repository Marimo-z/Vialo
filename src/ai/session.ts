import { create } from "zustand"
import { api, errorMessage } from "../api"
import { useWorkspace } from "../store"
import { cancelAiChat, startAiChat } from "./client"
import { resolveContext } from "./context"
import { buildUserContent, CONTINUE_PROMPT, systemPromptFor } from "./prompts"
import {
  type AiConfig,
  type AiContextMode,
  type AiMessage,
  type AiMode,
  type AiPolishKind,
  type AiPrompts,
  type AiProvider,
  createProvider,
} from "./types"
import { t } from "../i18n"

type SendPayload = {
  prompt?: string
  selection: string
  document: string
  cursor: number
  range?: { from: number; to: number }
}

type AiSessionState = {
  config: AiConfig
  loaded: boolean
  mode: AiMode
  contextMode: AiContextMode
  polishKind: AiPolishKind
  messages: AiMessage[]
  draft: string
  input: string
  busy: boolean
  error: string | null
  truncated: boolean
  contextChars: number
  lastPayload: SendPayload | null
  disposeStream: (() => void) | null
  loadConfig: () => Promise<void>
  saveConfig: (config: AiConfig) => Promise<void>
  setActiveProvider: (id: string) => Promise<void>
  upsertProvider: (provider: AiProvider) => Promise<void>
  removeProvider: (id: string) => Promise<void>
  setPrompts: (prompts: AiPrompts) => Promise<void>
  setMode: (mode: AiMode) => void
  setContextMode: (mode: AiContextMode) => void
  setPolishKind: (kind: AiPolishKind) => void
  setInput: (input: string) => void
  clearChat: () => void
  clearDraft: () => void
  setDraft: (draft: string) => void
  send: (options: SendPayload) => Promise<void>
  retry: () => Promise<void>
  continueWriting: (options: SendPayload) => Promise<void>
  stop: () => Promise<void>
  runPolish: (
    kind: AiPolishKind,
    selection: string,
    document: string,
    cursor: number,
    range?: { from: number; to: number },
  ) => Promise<void>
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

function friendlyError(message: string): string {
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
  lastPayload: null,
  disposeStream: null,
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
    set({ mode, error: null })
  },
  setContextMode(contextMode) {
    set({ contextMode })
  },
  setPolishKind(polishKind) {
    set({ polishKind, mode: "polish" })
  },
  setInput(input) {
    set({ input })
  },
  clearChat() {
    set({ messages: [], draft: "", error: null, lastPayload: null, truncated: false, contextChars: 0 })
  },
  clearDraft() {
    set({ draft: "" })
  },
  setDraft(draft) {
    set({ draft })
  },
  async send(options) {
    const state = get()
    if (state.busy) return
    const provider = activeProvider(state.config)
    if (!provider) {
      set({ error: "no-provider" })
      return
    }
    const userPrompt = (options.prompt ?? state.input).trim()
    if (!userPrompt && state.mode !== "polish") return

    const resolved = resolveContext({
      contextMode: state.contextMode,
      selection: options.selection,
      document: options.document,
      cursor: options.cursor,
    })

    if (state.mode === "polish" && resolved.missingSelection) {
      useWorkspace.getState().setToast(t("aiNoSelection"))
      return
    }
    if (state.contextMode === "selection" && resolved.missingSelection && state.mode !== "write") {
      useWorkspace.getState().setToast(t("aiNoSelectionContext"))
      return
    }

    // Write with empty selection context: fall back to caret vicinity silently.
    const effectiveMode =
      resolved.missingSelection && state.mode === "write" ? ("document" as const) : resolved.mode
    const effective =
      effectiveMode === "document" && resolved.missingSelection
        ? resolveContext({
            contextMode: "document",
            selection: options.selection,
            document: options.document,
            cursor: options.cursor,
          })
        : { ...resolved, mode: effectiveMode }

    const content = buildUserContent({
      prompt: userPrompt || (state.mode === "polish" ? "Please revise the text." : ""),
      contextMode: effective.mode,
      selection: effective.mode === "selection" ? effective.text : options.selection,
      document: effective.mode === "document" ? effective.text : options.document,
      truncated: effective.truncated,
    })

    const history =
      state.mode === "chat"
        ? state.messages.filter((message) => message.role !== "system")
        : ([] as AiMessage[])
    const messages: AiMessage[] = [
      {
        role: "system",
        content: systemPromptFor(state.mode, state.polishKind, state.config.prompts),
      },
      ...history,
      { role: "user", content },
    ]

    set({
      busy: true,
      error: null,
      draft: "",
      truncated: effective.truncated,
      contextChars: effective.chars,
      // Keep the composer text only when this send used an explicit preset prompt.
      input: options.prompt != null ? state.input : "",
      lastPayload: { ...options, prompt: userPrompt },
      messages: state.mode === "chat" ? [...history, { role: "user", content }] : state.messages,
    })

    let assistant = ""
    try {
      const stream = await startAiChat(messages, provider, {
        onChunk(text) {
          assistant += text
          set({ draft: assistant })
        },
        onDone() {
          const current = get()
          current.disposeStream?.()
          if (!assistant.trim()) {
            set({ busy: false, disposeStream: null, draft: "" })
            return
          }

          // Preview-first for write/polish; chat commits into the thread.
          if (current.mode === "chat") {
            set({
              busy: false,
              disposeStream: null,
              draft: "",
              messages: [...current.messages, { role: "assistant", content: assistant }],
            })
            return
          }

          set({ busy: false, disposeStream: null, draft: assistant })
        },
        onError(message) {
          get().disposeStream?.()
          set({ busy: false, disposeStream: null, error: friendlyError(message) })
        },
      })
      set({ disposeStream: stream.dispose })
    } catch (error) {
      set({ busy: false, disposeStream: null, error: friendlyError(errorMessage(error)) })
    }
  },
  async retry() {
    const payload = get().lastPayload
    if (!payload?.prompt || get().busy) return
    // Drop the last turn so chat history does not duplicate on regenerate.
    if (get().mode === "chat") {
      let messages = get().messages
      if (messages[messages.length - 1]?.role === "assistant") messages = messages.slice(0, -1)
      if (messages[messages.length - 1]?.role === "user") messages = messages.slice(0, -1)
      set({ messages })
    }
    await get().send(payload)
  },
  async continueWriting(options) {
    set({ mode: "write", contextMode: options.selection.trim() ? "selection" : "document" })
    await get().send({
      ...options,
      prompt: CONTINUE_PROMPT,
    })
  },
  async stop() {
    get().disposeStream?.()
    await cancelAiChat().catch(() => undefined)
    const current = get()
    const partial = current.draft.trim()
    if (current.mode === "chat" && partial) {
      set({
        busy: false,
        disposeStream: null,
        draft: "",
        messages: [...current.messages, { role: "assistant", content: partial }],
      })
      return
    }
    set({ busy: false, disposeStream: null })
  },
  async runPolish(kind, selection, document, cursor, range) {
    if (!selection.trim()) {
      useWorkspace.getState().setToast(t("aiNoSelection"))
      set({ mode: "polish", polishKind: kind, contextMode: "selection" })
      return
    }
    set({ mode: "polish", polishKind: kind, contextMode: "selection" })
    await get().send({
      prompt: "Please revise the text according to the system instruction.",
      selection,
      document,
      cursor,
      range,
    })
  },
}))

export function getActiveProvider(): AiProvider | null {
  return activeProvider(useAiSession.getState().config)
}

export { createProvider }
