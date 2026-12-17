import { AiPane } from "./AiSettings"
import { palettes } from "../themes"
import { selectPalette } from "../prefs"
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { LOCALE_CHOICES, type ContentWidth, type LineEndingChoice, type LocaleChoice, type ThemeChoice } from "../api"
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
import {
  ChoiceRow,
  RadioRow,
  SelectRow,
  SettingsActionRow,
  SliderRow,
  ToggleRow,
} from "./SettingsFields"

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
      ...[...palettes.light, ...palettes.dark].map(id => `palette_${id}` as const),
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
  const selected = useWorkspace(state => state.palettes)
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
      {(["light", "dark"] as const).map(mode => {
        const label = t(mode === "light" ? "themeLight" : "themeDark")
        return (
          <div className="settings-row" key={mode} role="group" aria-label={label}>
            <span className="settings-label">{label}</span>
            <div className="palette-grid">
              {palettes[mode].map(id => (
                <button type="button" key={id} className="palette-card"
                  aria-pressed={selected[mode] === id} onClick={() => selectPalette(id)}>
                  <span className="palette-sample" data-mode={mode} data-palette={id} aria-hidden="true">
                    Aa{selected[mode] === id && <b>✓</b>}
                  </span>
                  {t(`palette_${id}`)}
                </button>
              ))}
            </div>
          </div>
        )
      })}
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

  const pane = useRef<HTMLDivElement>(null)
  const matched = useRef<HTMLElement | null>(null)
  const visibleSections = useMemo(() => SECTIONS.filter((item) => sectionMatches(item, query)), [query, localeEpoch])

  useEffect(() => {
    if (!open) return
    if (visibleSections.some((item) => item.id === section)) return
    if (visibleSections[0]) useWorkspace.getState().setSettingsSection(visibleSections[0].id)
  }, [open, section, visibleSections])

  useLayoutEffect(() => {
    const node = pane.current
    matched.current = null
    if (!node || !open) return
    node.scrollTop = 0
    const term = query.trim().toLowerCase()
    if (!term) return
    const targets = [...node.querySelectorAll<HTMLElement>(
      ".settings-label, .settings-ai-block-head button, .settings-row button, .settings-row label, .settings-row option",
    )]
    const text = (el: HTMLElement) => (el.textContent || el.getAttribute("aria-label") || "").trim().toLowerCase()
    const hit = targets.find(el => text(el) === term) ?? targets.find(el => text(el).includes(term))
    if (!hit) return
    const row = hit.closest<HTMLElement>(".settings-row, .settings-ai-block") ?? hit
    matched.current = row
    const anchor = hit.closest("select") ?? hit
    anchor.scrollIntoView({ block: "center" })
  }, [open, query, section, localeEpoch])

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
            onKeyDown={event => {
              if (event.nativeEvent.isComposing || event.keyCode === 229 || event.key !== "Enter") return
              event.preventDefault()
              const row = matched.current
              const control = row?.querySelector<HTMLElement>("button.is-on:not(:disabled), input:checked:not(:disabled)")
                ?? row?.querySelector<HTMLElement>("input:not(:disabled), select:not(:disabled), textarea:not(:disabled), button:not(.settings-help):not(:disabled)")
              control?.focus()
            }}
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
          <div className="settings-pane" ref={pane}>
            {visibleSections.length === 0 ? <p className="settings-empty">{t("settingsNoMatches")}</p> : <SectionBody section={section as Section} />}
          </div>
        </div>
      </div>
    </div>
  )
}
