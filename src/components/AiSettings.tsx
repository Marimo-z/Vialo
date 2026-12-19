import { Select } from "./Select"
import { useEffect, useState } from "react"
import { startAiChat } from "../ai/client"
import { DEFAULT_PROMPTS, PROMPT_KEYS } from "../ai/prompts"
import { createProvider, useAiSession } from "../ai/session"
import { AI_VENDORS, getVendor, type AiPreset, type AiPromptKey, type AiProvider } from "../ai/types"
import { IconEdit, IconPlus, IconTest, IconTrash } from "./icons"
import { IconTipButton } from "./Tip"
import { errorMessage } from "../api"
import { t } from "../i18n"
import { useWorkspace } from "../store"
import { useDialogFocus } from "./useDialogFocus"

function promptLabel(key: AiPromptKey): string {
  switch (key) {
    case "chat":
      return t("aiPromptChat")
    case "write":
      return t("aiPromptWrite")
    case "polish":
      return t("aiPolishDefault")
    case "concise":
      return t("aiPolishConcise")
    case "formal":
      return t("aiPolishFormal")
    case "expand":
      return t("aiPolishExpand")
    case "fix":
      return t("aiPolishFix")
  }
}

type ModelDraft = {
  id?: string
  preset: AiPreset
  name: string
  baseUrl: string
  apiKey: string
  model: string
  temperature: number
}

function blankDraft(existing: AiProvider[]): ModelDraft {
  const seed = createProvider("deepseek", undefined, existing)
  return {
    preset: seed.preset,
    name: seed.name,
    baseUrl: seed.baseUrl,
    apiKey: seed.apiKey,
    model: seed.model,
    temperature: seed.temperature ?? 0.7,
  }
}

function draftFromProvider(provider: AiProvider): ModelDraft {
  return {
    id: provider.id,
    preset: provider.preset,
    name: provider.name,
    baseUrl: provider.baseUrl,
    apiKey: provider.apiKey,
    model: provider.model,
    temperature: provider.temperature ?? 0.7,
  }
}

function draftToProvider(draft: ModelDraft, existing: AiProvider[]): AiProvider {
  if (draft.id) {
    return {
      id: draft.id,
      name: draft.name || draft.model,
      preset: draft.preset,
      baseUrl: draft.baseUrl,
      apiKey: draft.apiKey,
      model: draft.model,
      temperature: draft.temperature,
    }
  }
  return {
    ...createProvider(draft.preset, draft.model, existing),
    name: draft.name || draft.model,
    baseUrl: draft.baseUrl,
    apiKey: draft.apiKey,
    model: draft.model,
    temperature: draft.temperature,
  }
}

function testProvider(provider: AiProvider, onDone: () => void) {
  void startAiChat(
    [
      { role: "system", content: "Reply with OK only." },
      { role: "user", content: "ping" },
    ],
    provider,
    {
      onChunk: () => undefined,
      onDone: () => {
        useWorkspace.getState().setToast(t("aiTestOk"))
        onDone()
      },
      onError: (message) => {
        useWorkspace.getState().setToast(`${t("aiTestFail")}: ${message}`)
        onDone()
      },
    },
  )
    .then((stream) => {
      window.setTimeout(() => stream.dispose(), 20_000)
    })
    .catch((error) => {
      useWorkspace.getState().setToast(`${t("aiTestFail")}: ${errorMessage(error)}`)
      onDone()
    })
}

function AiModelDialog({
  draft,
  onChange,
  onClose,
  onSave,
}: {
  draft: ModelDraft
  onChange: (next: ModelDraft) => void
  onClose: () => void
  onSave: () => void
}) {
  const [testing, setTesting] = useState(false)
  const vendor = getVendor(draft.preset)
  const dialog = useDialogFocus<HTMLDivElement>(true, onClose)

  return (
    <div
      className="settings-ai-dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target !== event.currentTarget) return
        event.preventDefault()
        onClose()
      }}
    >
      <div className="settings-ai-dialog" role="dialog" aria-modal="true" aria-label={draft.id ? t("aiEditModel") : t("aiAddModel")} ref={dialog} tabIndex={-1}>
        <header>
          <h4>{draft.id ? t("aiEditModel") : t("aiAddModel")}</h4>
          <button aria-label={t("close")} onClick={onClose} type="button">
            ×
          </button>
        </header>
        <div className="settings-ai-dialog-body">
          <label>
            <span>{t("aiProviderPreset")}</span>
            <Select
              data-dialog-initial
              onChange={(event) => {
                const preset = event.target.value
                const next = getVendor(preset)
                const sibling = useAiSession.getState().config.providers.find((item) => item.preset === preset)
                onChange({
                  ...draft,
                  preset,
                  name: next.defaultModel || next.label,
                  baseUrl: sibling?.baseUrl || next.baseUrl,
                  apiKey: sibling?.apiKey || (preset === draft.preset ? draft.apiKey : ""),
                  model: next.defaultModel,
                })
              }}
              value={draft.preset}
            >
              {AI_VENDORS.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                  {item.site ? ` · ${item.site}` : ""}
                  {item.needsRoute ? ` · ${t("aiNeedsRoute")}` : ""}
                </option>
              ))}
            </Select>
          </label>
          <label>
            <span>{t("aiProviderModel")}</span>
            <input
              onChange={(event) =>
                onChange({
                  ...draft,
                  model: event.target.value,
                  name: event.target.value || draft.name,
                })
              }
              placeholder={vendor.defaultModel || t("aiModelPlaceholder")}
              value={draft.model}
            />
          </label>
          <label>
            <span>{t("aiProviderName")}</span>
            <input onChange={(event) => onChange({ ...draft, name: event.target.value })} value={draft.name} />
          </label>
          <label>
            <span>{t("aiProviderBaseUrl")}</span>
            <input onChange={(event) => onChange({ ...draft, baseUrl: event.target.value })} value={draft.baseUrl} />
          </label>
          <label>
            <span>{t("aiProviderApiKey")}</span>
            <input
              onChange={(event) => onChange({ ...draft, apiKey: event.target.value })}
              placeholder={vendor.needsKey ? undefined : t("aiKeyOptional")}
              type="password"
              value={draft.apiKey}
            />
          </label>
          <label>
            <span>{t("aiProviderTemperature")}</span>
            <input
              max={2}
              min={0}
              onChange={(event) => onChange({ ...draft, temperature: Number(event.target.value) })}
              step={0.1}
              type="number"
              value={draft.temperature}
            />
          </label>
        </div>
        <footer>
          <button
            className="ghost"
            disabled={testing}
            onClick={() => {
              setTesting(true)
              testProvider(draftToProvider(draft, useAiSession.getState().config.providers), () => setTesting(false))
            }}
            type="button"
          >
            {t("aiTestConnection")}
          </button>
          <div className="settings-ai-dialog-actions">
            <button className="ghost" onClick={onClose} type="button">
              {t("cancel")}
            </button>
            <button className="primary" onClick={onSave} type="button">
              {t("aiSaveModel")}
            </button>
          </div>
        </footer>
      </div>
    </div>
  )
}

export function AiPane() {
  const config = useAiSession((state) => state.config)
  const loaded = useAiSession((state) => state.loaded)
  const [draft, setDraft] = useState<ModelDraft | null>(null)
  const [promptKey, setPromptKey] = useState<AiPromptKey>("chat")

  useEffect(() => {
    if (!loaded) void useAiSession.getState().loadConfig()
  }, [loaded])

  const promptValue = config.prompts[promptKey] ?? DEFAULT_PROMPTS[promptKey]

  const [testingId, setTestingId] = useState<string | null>(null)

  const saveDraft = () => {
    if (!draft) return
    const provider = draftToProvider(draft, config.providers)
    void useAiSession.getState().upsertProvider(provider).then(() => {
      if (!draft.id) void useAiSession.getState().setActiveProvider(provider.id)
      setDraft(null)
    })
  }

  return (
    <>
      <h3>{t("settingsAi")}</h3>

      <div className="settings-ai-block">
        <div className="settings-ai-block-head">
          <span className="settings-label">{t("aiModelList")}</span>
          <IconTipButton onClick={() => setDraft(blankDraft(config.providers))} placement="bottom" tip={t("aiAddModel")}>
            <IconPlus />
          </IconTipButton>
        </div>
        <div className="settings-ai-table">
          {config.providers.length === 0 ? (
            <div className="settings-ai-empty">{t("aiEmptyBody")}</div>
          ) : (
            config.providers.map((provider) => {
              const active = provider.id === config.activeProviderId
              const vendor = getVendor(provider.preset)
              return (
                <div className={active ? "settings-ai-row is-active" : "settings-ai-row"} key={provider.id}>
                  <button
                    className="settings-ai-row-main"
                    onClick={() => void useAiSession.getState().setActiveProvider(provider.id)}
                    type="button"
                  >
                    <span className="settings-ai-vendor">{vendor.label}</span>
                    <span className="settings-ai-model">{provider.model || provider.name}</span>
                  </button>
                  <div className="settings-ai-row-actions">
                    <IconTipButton
                      disabled={testingId === provider.id}
                      onClick={() => {
                        setTestingId(provider.id)
                        testProvider(provider, () => setTestingId(null))
                      }}
                      placement="bottom"
                      tip={t("aiTest")}
                    >
                      <IconTest />
                    </IconTipButton>
                    <IconTipButton
                      onClick={() => setDraft(draftFromProvider(provider))}
                      placement="bottom"
                      tip={t("aiEdit")}
                    >
                      <IconEdit />
                    </IconTipButton>
                    <IconTipButton
                      onClick={() => void useAiSession.getState().removeProvider(provider.id)}
                      placement="bottom"
                      tip={t("aiDelete")}
                    >
                      <IconTrash />
                    </IconTipButton>
                  </div>
                </div>
              )
            })
          )}
        </div>
      </div>

      <div className="settings-ai-block">
        <div className="settings-ai-block-head">
          <span className="settings-label">{t("aiPrompts")}</span>
          <button
            className="settings-ai-prompt-reset"
            onClick={() => {
              const prompts = { ...config.prompts }
              delete prompts[promptKey]
              void useAiSession.getState().setPrompts(prompts)
            }}
            type="button"
          >
            {t("aiPromptReset")}
          </button>
        </div>
        <div className="settings-ai-table settings-ai-prompts">
          <div className="settings-ai-prompt-tabs" role="tablist" aria-label={t("aiPromptKind")}>
            {PROMPT_KEYS.map((key) => (
              <button
                aria-selected={promptKey === key}
                className={promptKey === key ? "is-on" : undefined}
                key={key}
                onClick={() => setPromptKey(key)}
                role="tab"
                type="button"
              >
                {promptLabel(key)}
              </button>
            ))}
          </div>
          <div className="settings-ai-prompt-body">
            <textarea
              aria-label={t("aiPromptBody")}
              className="settings-ai-prompt"
              onChange={(event) => {
                const value = event.target.value
                const prompts = { ...config.prompts }
                if (value.trim() === DEFAULT_PROMPTS[promptKey].trim()) delete prompts[promptKey]
                else prompts[promptKey] = value
                void useAiSession.getState().setPrompts(prompts)
              }}
              rows={8}
              value={promptValue}
            />
          </div>
        </div>
      </div>

      {draft ? (
        <AiModelDialog draft={draft} onChange={setDraft} onClose={() => setDraft(null)} onSave={saveDraft} />
      ) : null}
    </>
  )
}
