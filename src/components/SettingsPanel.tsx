import { useEffect, useMemo, useState } from "react"
import { startAiChat } from "../ai/client"
import { DEFAULT_PROMPTS, PROMPT_KEYS } from "../ai/prompts"
import { createProvider, useAiSession } from "../ai/session"
import { AI_VENDORS, getVendor, type AiPreset, type AiPromptKey, type AiProvider } from "../ai/types"
import { errorMessage, LOCALE_CHOICES, type ContentWidth, type LineEndingChoice, type LocaleChoice, type ThemeChoice } from "../api"
import { EDITOR_FONT_PRESETS, LINE_HEIGHT_PRESETS, MONO_FONT_PRESETS } from "../appearance"
import { editorBridge } from "../editor/bridge"
import { localeNativeLabel, t, type Key } from "../i18n"
import { useWorkspace } from "../store"
import { useDialogFocus } from "./useDialogFocus"
import {
  clearRecentRoots,
  toggleReadOnlyMode,
  persistPreference,
  setAutoSave,
  setBlockMath,
  setContentWidth,
  setAutoPair,
  setAutoCheckUpdates,
  setCustomTheme,
  setDefaultLineEnding,
  setExportBareHtml,
  setFontSize,
  setEditorFont,
  setMonoFont,
  setLineHeight,
  setAutoSaveDelay,
  setSpellcheck,
  setImageDotSlash,
  setInlineMath,
  setLocale,
  setMermaidDiagrams,
  setOpenExportFolder,
  setPreferRelativeImages,
  setSmartPaste,
  setTheme,
  openThemesFolder,
} from "../workspace"
import { IconEdit, IconPlus, IconTest, IconTrash } from "./icons"
import {
  ChoiceRow,
  RadioRow,
  SelectRow,
  SettingsActionRow,
  SliderRow,
  ToggleRow,
} from "./SettingsFields"
import { IconTipButton } from "./Tip"

type Section = "file" | "editor" | "image" | "markdown" | "export" | "appearance" | "general" | "ai"

const SECTIONS: { id: Section; label: Key; terms: Key[] }[] = [
  {
    id: "file",
    label: "settingsFile",
    terms: ["settingsFile", "saveMode", "manualSave", "autoSave", "autoSaveDelay", "recent", "clearRecent"],
  },
  {
    id: "editor",
    label: "settingsEditor",
    terms: [
      "settingsEditor",
      "lineEnding",
      "autoPair",
      "smartPaste",
      "spellcheck",
      "toolbar",
      "focusMode",
      "typewriterMode",
      "backToTop",
      "readOnlyMode",
    ],
  },
  {
    id: "image",
    label: "settingsImage",
    terms: ["settingsImage", "preferRelativeImages", "imageDotSlash"],
  },
  {
    id: "markdown",
    label: "settingsMarkdown",
    terms: ["settingsMarkdown", "inlineMath", "blockMath", "mermaidDiagrams"],
  },
  {
    id: "export",
    label: "settingsExport",
    terms: ["settingsExport", "openExportFolder", "exportBareHtml"],
  },
  {
    id: "appearance",
    label: "settingsAppearance",
    terms: [
      "settingsAppearance",
      "menuTheme",
      "fontSize",
      "editorFont",
      "monoFont",
      "lineHeight",
      "contentWidth",
      "customTheme",
      "openThemesFolder",
    ],
  },
  {
    id: "ai",
    label: "settingsAi",
    terms: ["settingsAi", "aiModelList", "aiPrompts", "aiAddModel", "aiActiveProvider"],
  },
  {
    id: "general",
    label: "settingsGeneral",
    terms: ["settingsGeneral", "systemLanguage", "menuLanguage", "localeSystem", "autoCheckUpdates"],
  },
]

function sectionMatches(section: (typeof SECTIONS)[number], query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  return section.terms.some((key) => t(key).toLowerCase().includes(q))
}

function FilePane() {
  const autoSave = useWorkspace((state) => state.autoSave)
  const autoSaveDelayMs = useWorkspace((state) => state.autoSaveDelayMs)
  const recentCount = useWorkspace((state) => state.recentRoots.length)
  return (
    <>
      <h3>{t("settingsFile")}</h3>
      <RadioRow
        hint={t("saveModeHint")}
        label={t("saveMode")}
        onChange={(value) => void setAutoSave(value === "auto")}
        options={[
          { id: "manual", label: t("manualSave") },
          { id: "auto", label: t("autoSave") },
        ]}
        value={autoSave ? "auto" : "manual"}
      />
      {autoSave ? (
        <ChoiceRow
          label={t("autoSaveDelay")}
          onChange={(value) => void setAutoSaveDelay(value)}
          options={[
            { id: 300, label: t("autoSaveDelayFast") },
            { id: 900, label: t("autoSaveDelayNormal") },
            { id: 2000, label: t("autoSaveDelaySlow") },
          ]}
          value={autoSaveDelayMs}
        />
      ) : null}
      <SettingsActionRow label={t("recent")}>
        <button
          disabled={recentCount === 0}
          onClick={() => {
            void clearRecentRoots().then(() => {
              useWorkspace.getState().setToast(t("clearRecentDone"))
              window.setTimeout(() => {
                if (useWorkspace.getState().toast === t("clearRecentDone")) useWorkspace.getState().setToast(null)
              }, 2000)
            })
          }}
          type="button"
        >
          {t("clearRecent")}
        </button>
      </SettingsActionRow>
    </>
  )
}

function EditorPaneSettings() {
  const toolbarVisible = useWorkspace((state) => state.toolbarVisible)
  const focusMode = useWorkspace((state) => state.focusMode)
  const typewriterMode = useWorkspace((state) => state.typewriterMode)
  const readOnlyMode = useWorkspace((state) => state.readOnlyMode)
  const showBackToTop = useWorkspace((state) => state.showBackToTop)
  const defaultLineEnding = useWorkspace((state) => state.defaultLineEnding)
  const autoPair = useWorkspace((state) => state.autoPair)
  const smartPaste = useWorkspace((state) => state.smartPaste)
  const spellcheck = useWorkspace((state) => state.spellcheck)
  return (
    <>
      <h3>{t("settingsEditor")}</h3>
      <RadioRow
        hint={t("lineEndingHint")}
        label={t("lineEnding")}
        onChange={(value) => void setDefaultLineEnding(value)}
        options={[
          { id: "auto" as LineEndingChoice, label: t("lineEndingAuto") },
          { id: "lf" as LineEndingChoice, label: "LF", description: t("lineEndingUnix") },
          { id: "crlf" as LineEndingChoice, label: "CRLF", description: t("lineEndingWindows") },
        ]}
        value={defaultLineEnding}
      />
      <ToggleRow checked={autoPair} hint={t("autoPairHint")} label={t("autoPair")} onChange={(value) => void setAutoPair(value)} />
      <ToggleRow checked={smartPaste} hint={t("smartPasteHint")} label={t("smartPaste")} onChange={(value) => void setSmartPaste(value)} />
      <ToggleRow
        checked={showBackToTop}
        label={t("backToTop")}
        onChange={(showBackToTop) => {
          useWorkspace.setState({ showBackToTop })
          void persistPreference()
        }}
      />
      <ToggleRow checked={spellcheck} hint={t("spellcheckHint")} label={t("spellcheck")} onChange={(value) => void setSpellcheck(value)} />
      <ToggleRow
        checked={toolbarVisible}
        label={t("toolbar")}
        onChange={(value) => {
          useWorkspace.getState().setToolbarVisible(value)
          void persistPreference()
        }}
      />
      <ToggleRow
        checked={focusMode}
        hint={t("focusModeHint")}
        label={t("focusMode")}
        onChange={(value) => {
          useWorkspace.getState().setFocusMode(value)
          void persistPreference()
        }}
      />
      <ToggleRow
        checked={typewriterMode}
        hint={t("typewriterModeHint")}
        label={t("typewriterMode")}
        onChange={(value) => {
          useWorkspace.getState().setTypewriterMode(value)
          editorBridge.current?.setTypewriter(value)
          void persistPreference()
        }}
      />
      <ToggleRow
        checked={readOnlyMode}
        hint={t("readOnlyModeHint")}
        label={t("readOnlyMode")}
        onChange={toggleReadOnlyMode}
      />
    </>
  )
}

function ExportPane() {
  const openExportFolder = useWorkspace((state) => state.openExportFolder)
  const exportBareHtml = useWorkspace((state) => state.exportBareHtml)
  return (
    <>
      <h3>{t("settingsExport")}</h3>
      <ToggleRow checked={openExportFolder} label={t("openExportFolder")} onChange={(value) => void setOpenExportFolder(value)} />
      <ToggleRow checked={exportBareHtml} label={t("exportBareHtml")} onChange={(value) => void setExportBareHtml(value)} />
    </>
  )
}

function ImagePane() {
  const preferRelativeImages = useWorkspace((state) => state.preferRelativeImages)
  const imageDotSlash = useWorkspace((state) => state.imageDotSlash)
  return (
    <>
      <h3>{t("settingsImage")}</h3>
      <ToggleRow
        checked={preferRelativeImages}
        label={t("preferRelativeImages")}
        onChange={(value) => {
          void setPreferRelativeImages(value)
          if (!value && imageDotSlash) void setImageDotSlash(false)
        }}
      />
      <ToggleRow
        checked={imageDotSlash}
        disabled={!preferRelativeImages}
        hint={preferRelativeImages ? undefined : t("imageDotSlashDependsHint")}
        label={t("imageDotSlash")}
        onChange={(value) => void setImageDotSlash(value)}
      />
    </>
  )
}

function MarkdownPane() {
  const inlineMath = useWorkspace((state) => state.inlineMath)
  const blockMath = useWorkspace((state) => state.blockMath)
  const mermaidDiagrams = useWorkspace((state) => state.mermaidDiagrams)
  return (
    <>
      <h3>{t("settingsMarkdown")}</h3>
      <ToggleRow
        checked={inlineMath}
        hint={t("inlineMathHint")}
        label={t("inlineMath")}
        onChange={(value) => void setInlineMath(value)}
      />
      <ToggleRow
        checked={blockMath}
        hint={t("blockMathHint")}
        label={t("blockMath")}
        onChange={(value) => void setBlockMath(value)}
      />
      <ToggleRow
        checked={mermaidDiagrams}
        hint={t("mermaidHint")}
        label={t("mermaidDiagrams")}
        onChange={(value) => void setMermaidDiagrams(value)}
      />
    </>
  )
}

const EDITOR_FONT_LABEL: Record<(typeof EDITOR_FONT_PRESETS)[number], Key> = {
  default: "fontDefault",
  serif: "fontSerif",
  sans: "fontSans",
  songti: "fontSongti",
}

const MONO_FONT_LABEL: Record<(typeof MONO_FONT_PRESETS)[number], Key> = {
  default: "fontDefault",
  cascadiacode: "fontCascadia",
  consolas: "fontConsolas",
  jetbrains: "fontJetBrains",
}

function AppearancePane() {
  const theme = useWorkspace((state) => state.theme)
  const fontSize = useWorkspace((state) => state.fontSize)
  const editorFont = useWorkspace((state) => state.editorFont)
  const monoFont = useWorkspace((state) => state.monoFont)
  const lineHeight = useWorkspace((state) => state.lineHeight)
  const contentWidth = useWorkspace((state) => state.contentWidth)
  const customTheme = useWorkspace((state) => state.customTheme)
  return (
    <>
      <h3>{t("settingsAppearance")}</h3>
      <ChoiceRow
        label={t("menuTheme")}
        onChange={(value) => void setTheme(value)}
        options={[
          { id: "system" as ThemeChoice, label: t("themeSystem") },
          { id: "light" as ThemeChoice, label: t("themeLight") },
          { id: "dark" as ThemeChoice, label: t("themeDark") },
        ]}
        value={theme}
      />
      <SliderRow label={t("fontSize")} max={32} min={14} onChange={(value) => void setFontSize(value)} value={fontSize} />
      <ChoiceRow
        label={t("editorFont")}
        onChange={(value) => void setEditorFont(value)}
        options={EDITOR_FONT_PRESETS.map((id) => ({ id, label: t(EDITOR_FONT_LABEL[id]) }))}
        value={editorFont}
      />
      <ChoiceRow
        label={t("monoFont")}
        onChange={(value) => void setMonoFont(value)}
        options={MONO_FONT_PRESETS.map((id) => ({ id, label: t(MONO_FONT_LABEL[id]) }))}
        value={monoFont}
      />
      <ChoiceRow
        label={t("lineHeight")}
        onChange={(value) => void setLineHeight(value)}
        options={LINE_HEIGHT_PRESETS.map((id) => ({ id, label: String(id) }))}
        value={lineHeight}
      />
      <ChoiceRow
        label={t("contentWidth")}
        onChange={(value) => void setContentWidth(value)}
        options={[
          { id: "narrow" as ContentWidth, label: t("widthNarrow") },
          { id: "normal" as ContentWidth, label: t("widthNormal") },
          { id: "wide" as ContentWidth, label: t("widthWide") },
        ]}
        value={contentWidth}
      />
      <ToggleRow checked={customTheme} label={t("customTheme")} onChange={(value) => void setCustomTheme(value)} />
      <div className="settings-row">
        <span className="settings-label" />
        <div className="settings-actions">
          <button onClick={() => void openThemesFolder()} type="button">
            {t("openThemesFolder")}
          </button>
        </div>
      </div>
    </>
  )
}

function GeneralPane() {
  const locale = useWorkspace((state) => state.locale)
  const autoCheckUpdates = useWorkspace((state) => state.autoCheckUpdates)
  return (
    <>
      <h3>{t("settingsGeneral")}</h3>
      <SelectRow
        hint={t("localeHint")}
        label={t("systemLanguage")}
        onChange={(value) => void setLocale(value)}
        options={LOCALE_CHOICES.map((id) => ({ id: id as LocaleChoice, label: localeNativeLabel(id) }))}
        value={locale}
      />
      <ToggleRow
        checked={autoCheckUpdates}
        label={t("autoCheckUpdates")}
        onChange={(value) => void setAutoCheckUpdates(value)}
      />
    </>
  )
}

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
            <select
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
            </select>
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

function AiPane() {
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

function SectionBody({ section }: { section: Section }) {
  switch (section) {
    case "file":
      return <FilePane />
    case "editor":
      return <EditorPaneSettings />
    case "image":
      return <ImagePane />
    case "markdown":
      return <MarkdownPane />
    case "export":
      return <ExportPane />
    case "appearance":
      return <AppearancePane />
    case "ai":
      return <AiPane />
    case "general":
      return <GeneralPane />
  }
}

export function SettingsPanel() {
  const open = useWorkspace((state) => state.settingsOpen)
  const section = useWorkspace((state) => state.settingsSection)
  const localeEpoch = useWorkspace((state) => state.localeEpoch)
  const [query, setQuery] = useState("")
  const close = () => {
    setQuery("")
    useWorkspace.getState().setSettingsOpen(false)
  }
  const dialog = useDialogFocus<HTMLDivElement>(open, close)

  const visibleSections = useMemo(() => SECTIONS.filter((item) => sectionMatches(item, query)), [query, localeEpoch])

  useEffect(() => {
    if (!open) return
    if (visibleSections.some((item) => item.id === section)) return
    if (visibleSections[0]) useWorkspace.getState().setSettingsSection(visibleSections[0].id)
  }, [open, section, visibleSections])

  useEffect(() => {
    if (!open) setQuery("")
  }, [open])

  if (!open) return null

  return (
    <div
      className="dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target !== event.currentTarget) return
        event.preventDefault()
        close()
      }}
    >
      <div className="dialog settings-dialog" role="dialog" aria-modal="true" aria-label={t("settings")} ref={dialog} tabIndex={-1}>
        <header className="settings-header">
          <h2>{t("settings")}</h2>
          <button aria-label={t("close")} className="settings-close" onClick={close} type="button">
            ×
          </button>
        </header>
        <div className="settings-search">
          <input
            aria-label={t("settingsSearchPlaceholder")}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("settingsSearchPlaceholder")}
            type="search"
            value={query}
          />
        </div>
        <div className="settings-body">
          <nav className="settings-nav">
            {visibleSections.map((item) => (
              <button
                className={section === item.id ? "is-on" : undefined}
                key={item.id}
                onClick={() => useWorkspace.getState().setSettingsSection(item.id)}
                type="button"
              >
                {t(item.label)}
              </button>
            ))}
          </nav>
          <div className="settings-pane">
            {visibleSections.length === 0 ? <p className="settings-empty">{t("settingsNoMatches")}</p> : <SectionBody section={section as Section} />}
          </div>
        </div>
      </div>
    </div>
  )
}
