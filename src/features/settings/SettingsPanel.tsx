import { KeySettings, GeneralOptions } from "./GeneralOptions"
import { formatLabel, formats } from "../export/formats"
import { ExportSettings } from "../export/ExportSettings"
import { storePreference } from "../../shared/portable"
import { encodingIds, encodingLabel, legacy } from "../../shared/textFiles"
import { setEncodingPriority } from "../../shared/api"
import { IconRefresh } from "../../shared/ui/icons"
import { IconTipButton } from "../../shared/ui/Tip"
import { pdfKey, pdfPreferences, type PdfPreferences } from "../export/pdfPreferences"
import { FontPicker } from "./FontPicker"
import { LocalStoragePanel } from "./LocalStoragePanel"
import { LanguageSettings } from "./LanguageSettings"
import { CloseButton } from "../../shared/ui/CloseButton"
import { AiPane } from "../ai/AiSettings"
import { palettes } from "../../themes"
import { selectPalette } from "./prefs"
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { type ContentWidth, type LineEndingChoice, type ThemeChoice } from "../../shared/api"
import { SpellingPreference } from "../editor/SpellingControls"
import { setZoom, useZoom, zoomOptions } from "../../app/zoom"
import { applyCustomTheme, LINE_HEIGHT_PRESETS, MONO_FONT_PRESETS } from "./appearance"
import { editorBridge } from "../editor/bridge"
import { t, type Key } from "../../shared/i18n"
import { useWorkspace } from "../workspace/store"
import { useDialogFocus } from "../../shared/ui/useDialogFocus"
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
  setFontSize,
  setMonoFont,
  setLineHeight,
  setAutoSaveDelay,
  setImageDotSlash,
  setInlineMath,
  setMermaidDiagrams,
  setOpenExportFolder,
  setPreferRelativeImages,
  setSmartPaste,
  setTheme,
  openThemesFolder,
} from "../workspace/workspace"
import {
  ChoiceRow,
  SelectRow,
  SettingsActionRow,
  SliderRow,
  ToggleRow,
} from "./SettingsFields"

type Section = "keys" | "file" | "editor" | "image" | "markdown" | "export" | "appearance" | "general" | "ai"

const sectionIcons: Record<Section, string> = {
  keys: "M2 5h20v14H2zM6 9h1m4 0h1m4 0h1M6 12h1m4 0h1m4 0h1M8 15h8",
  file: "M6 3h8l5 5v13H6z M14 3v6h5 M9 13h7m-7 4h5",
  editor: "M4 5h9M4 10h6M4 15h3M10 20l1-4L20 7l3 3-9 9zM18 9l3 3",
  image: "M5 4h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V6q0-2 2-2zM3 17l6-6 4 4 3-3 5 5M16 8a1 1 0 1 0 0 .1",
  markdown: "M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2zM6 15V9l3 4 3-4v6M17 9v6m-2-2 2 2 2-2",
  export: "M12 15V3m-4 4 4-4 4 4M4 13v6q0 2 2 2h12q2 0 2-2v-6",
  appearance: "M12 3a9 9 0 1 0 0 18c3 0-1-5 3-5h2a5 5 0 0 0 4-5c0-4-4-8-9-8zM7 12h.2M10 8h.2M15 8h.2M18 12h.2",
  general: "M3 7h4m4 0h10M3 17h10m4 0h4M7 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0M13 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0",
  ai: "M10 4Q11 12 19 13Q11 14 10 22Q9 14 1 13Q9 12 10 4ZM19 2v6M16 5h6",
}

const SECTIONS: { id: Section; label: Key; terms: Key[] }[] = [
  {
    id: "general",
    label: "settingsGeneral",
    terms: ["startSession","startMode","startFolder","lastAction","cursorRestore","paneRestore","windowRestore","wheelZoom","wheelSpeed","trayClose","startLogin","defaultApp","lessMotion","saveFeedback","exportFeedback","configGroup","settingsGeneral", "systemLanguage", "menuLanguage", "localeSystem", "packImport", "packExport", "packReload", "autoCheckUpdates"],
  },
  {
    id: "appearance",
    label: "settingsAppearance",
    terms: [
      "settingsAppearance",
      "menuTheme",
      ...[...palettes.light, ...palettes.dark].map(id => `palette_${id}` as const),
      "zoom",
      "fontSize",
      "editorFont",
      "customFont",
      "importFont",
      "monoFont",
      "lineHeight",
      "contentWidth",
      "customTheme",
      "openThemesFolder",
      "themeReload",
    ],
  },
  {
    id: "editor",
    label: "settingsEditor",
    terms: [
      "settingsEditor",
      "autoPair",
      "smartPaste",
      "spellcheck", "spellLanguage", "spellSmart", "spellOff", "spellPersonal",
      "toolbar",
      "focusMode",
      "typewriterMode",
      "backToTop",
      "readOnlyMode",
    ],
  },
  { id: "keys", label: "keySettings", terms: ["keySettings","keyboardShortcuts","keySearch"] },
  {
    id: "markdown",
    label: "settingsMarkdown",
    terms: ["settingsMarkdown", "inlineMath", "blockMath", "mermaidDiagrams"],
  },
  {
    id: "file",
    label: "settingsFile",
    terms: ["settingsFile", "saveMode", "manualSave", "autoSave", "autoSaveDelay", "lineEnding", "recent", "clearRecent", "storageTitle"],
  },
  {
    id: "image",
    label: "settingsImage",
    terms: ["settingsImage", "showImages", "preferRelativeImages", "imageDotSlash"],
  },
  {
    id: "export",
    label: "settingsExport",
    terms: ["settingsExport", "openExportFolder", "exportBareHtml", "pdfFollow", "pdfTitle", "pdfDate", "pdfNumbers", "exportPdf"],
  },
  {
    id: "ai",
    label: "settingsAi",
    terms: ["settingsAi", "defaultTranslation", "aiModelList", "aiPrompts", "aiAddModel", "aiActiveProvider"],
  },
]

function sectionMatches(section: (typeof SECTIONS)[number], query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  if (section.id === "export" && ["Pandoc", ...formats.map(formatLabel)].some(label => label.toLowerCase().includes(q))) return true
  return section.terms.some((key) => t(key).toLowerCase().includes(q))
}

function FilePane() {
  const newEncoding = useWorkspace(state => state.newEncoding)
  const fallback = useWorkspace(state => state.fallbackEncoding)
  const options = encodingIds.map(id => ({ id, label: encodingLabel(id) }))
  const defaultLineEnding = useWorkspace((state) => state.defaultLineEnding)
  const autoSave = useWorkspace((state) => state.autoSave)
  const autoSaveDelayMs = useWorkspace((state) => state.autoSaveDelayMs)
  const recentCount = useWorkspace((state) => state.recentRoots.length)
  return (
    <>
      <h3>{t("settingsFile")}</h3>
      <ChoiceRow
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
      <SelectRow
        hint={t("lineEndingHint")}
        label={t("lineEnding")}
        onChange={(value) => void setDefaultLineEnding(value)}
        options={[
          { id: "auto" as LineEndingChoice, label: t("lineEndingAuto") },
          { id: "lf" as LineEndingChoice, label: `LF · ${t("lineEndingUnix")}` },
          { id: "crlf" as LineEndingChoice, label: `CRLF · ${t("lineEndingWindows")}` },
        ]}
        value={defaultLineEnding}
      />
      <SelectRow label={t("newEncoding")} value={newEncoding} options={options} onChange={value => {
        useWorkspace.setState({ newEncoding: value })
        persistPreference()
      }} />
      <SelectRow label={t("fallbackEncoding")} value={fallback}
        options={[{ id: "system" as const, label: t("followLocale") }, ...options.filter(option => legacy(option.id))]}
        onChange={value => {
          setEncodingPriority(value)
          useWorkspace.setState({ fallbackEncoding: value })
          persistPreference()
        }} />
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
      <LocalStoragePanel />
    </>
  )
}

function EditorPaneSettings() {
  const toolbarVisible = useWorkspace((state) => state.toolbarVisible)
  const focusMode = useWorkspace((state) => state.focusMode)
  const typewriterMode = useWorkspace((state) => state.typewriterMode)
  const readOnlyMode = useWorkspace((state) => state.readOnlyMode)
  const showBackToTop = useWorkspace((state) => state.showBackToTop)
  const autoPair = useWorkspace((state) => state.autoPair)
  const smartPaste = useWorkspace((state) => state.smartPaste)
  return (
    <>
      <h3>{t("settingsEditor")}</h3>
      <ToggleRow
        checked={toolbarVisible}
        label={t("toolbar")}
        onChange={(value) => {
          useWorkspace.getState().setToolbarVisible(value)
          void persistPreference()
        }}
      />
      <ToggleRow
        checked={showBackToTop}
        label={t("backToTop")}
        onChange={(showBackToTop) => {
          useWorkspace.setState({ showBackToTop })
          void persistPreference()
        }}
      />
      <div className="settings-group">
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
      </div>
      <div className="settings-group">
        <ToggleRow checked={autoPair} hint={t("autoPairHint")} label={t("autoPair")} onChange={(value) => void setAutoPair(value)} />
        <ToggleRow checked={smartPaste} hint={t("smartPasteHint")} label={t("smartPaste")} onChange={(value) => void setSmartPaste(value)} />
        <SpellingPreference />
      </div>
    </>
  )
}

function ExportPane() {
  const reveal = useWorkspace(state => state.openExportFolder)
  return <ExportSettings general={<ToggleRow checked={reveal} label={t("openExportFolder")}
    onChange={value => void setOpenExportFolder(value)} />} pdf={<PdfSettings />} />
}

function PdfSettings() {
  const [pdf, setPdf] = useState(pdfPreferences)
  function change(patch: Partial<PdfPreferences>) {
    const next = { ...pdf, ...patch }
    setPdf(next)
    try { storePreference(pdfKey, JSON.stringify(next)) } catch { useWorkspace.getState().setToast(t("pdfSettingsError")) }
  }
  return (
    <>
      <div className="settings-group">
        <h4>{t("pdfLabels")}</h4>
        <ToggleRow label={t("pdfTitle")} checked={pdf.title} onChange={title => change({ title })} />
        <ToggleRow label={t("pdfDate")} checked={pdf.date} onChange={date => change({ date })} />
        <ToggleRow label={t("pdfNumbers")} checked={pdf.numbers} onChange={numbers => change({ numbers })} />
      </div>
      <div className="settings-group">
        <h4>{t("pdfType")}</h4>
        <ToggleRow label={t("pdfFollow")} checked={pdf.follow} onChange={follow => change({ follow })} />
        {!pdf.follow && <div className="settings-typography">
          <FontPicker value={pdf.editorFont} onChange={editorFont => change({ editorFont })} />
          <SelectRow label={t("monoFont")} value={pdf.monoFont} onChange={monoFont => change({ monoFont })}
            options={MONO_FONT_PRESETS.map(id => ({ id, label: t(MONO_FONT_LABEL[id]) }))} />
          <SliderRow label={t("fontSize")} value={pdf.fontSize} min={14} max={32} onChange={fontSize => change({ fontSize })} />
          <ChoiceRow label={t("lineHeight")} value={pdf.lineHeight} onChange={lineHeight => change({ lineHeight })}
            options={LINE_HEIGHT_PRESETS.map(id => ({ id, label: String(id) }))} />
        </div>}
      </div>
    </>
  )
}

function ImagePane() {
  const showImages = useWorkspace(state => state.showImages)
  const preferRelativeImages = useWorkspace((state) => state.preferRelativeImages)
  const imageDotSlash = useWorkspace((state) => state.imageDotSlash)
  return (
    <>
      <h3>{t("settingsImage")}</h3>
      <ToggleRow checked={showImages} label={t("showImages")} onChange={value => {
        useWorkspace.setState({ showImages: value })
        persistPreference()
      }} />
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

const MONO_FONT_LABEL: Record<(typeof MONO_FONT_PRESETS)[number], Key> = {
  default: "fontDefault",
  cascadiacode: "fontCascadia",
  consolas: "fontConsolas",
  jetbrains: "fontJetBrains",
}

function CustomThemeRow({ enabled }: { enabled: boolean }) {
  const [status, setStatus] = useState<"loaded" | "error" | null>(null)
  useEffect(() => {
    const refresh = () => {
      if (!useWorkspace.getState().customTheme) return
      void applyCustomTheme().then(result => {
        if (result === "error") setStatus("error")
        if (result === "loaded") setStatus(null)
      })
    }
    refresh()
    window.addEventListener("focus", refresh)
    return () => window.removeEventListener("focus", refresh)
  }, [])

  useEffect(() => {
    if (status !== "loaded") return
    const timer = window.setTimeout(() => setStatus(null), 2000)
    return () => window.clearTimeout(timer)
  }, [status])

  return <div className="custom-theme-setting">
    <ToggleRow checked={enabled} label={t("customTheme")} onChange={on => {
      setStatus(null)
      void setCustomTheme(on).then(result => {
        if (result === "error") setStatus("error")
      })
    }} />
    <div className="custom-theme-actions">
      <button type="button" className="theme-folder" data-tip={t("openThemesFolder")}
        aria-label={t("openThemesFolder")} onClick={() => void openThemesFolder()}>
        <svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor"
          strokeWidth="1.5" strokeLinejoin="round" aria-hidden="true">
          <path d="M2 5a1 1 0 0 1 1-1h5l2 2h7a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1zM2 8h16" />
        </svg>
        {t("openThemesFolder")}
      </button>
      <code>custom.css</code>
      {enabled && <IconTipButton tip={t("themeReload")} onClick={async () => {
        const result = await applyCustomTheme()
        if (result === "loaded" || result === "error") setStatus(result)
      }}>
        <IconRefresh width={15} height={15} />
      </IconTipButton>}
      {enabled && status && <small role="status">{t(status === "error" ? "themeReadError" : "themeReloaded")}</small>}
    </div>
  </div>
}

function AppearancePane() {
  const zoom = useZoom(state => state.percent)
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
      <SelectRow label={t("zoom")} options={zoomOptions} value={zoom} onChange={(value) => void setZoom(value)} />
      <div className="settings-typography">
        <FontPicker value={editorFont} />
        <SelectRow
          label={t("monoFont")}
          onChange={(value) => void setMonoFont(value)}
          options={MONO_FONT_PRESETS.map((id) => ({ id, label: t(MONO_FONT_LABEL[id]) }))}
          value={monoFont}
        />
        <SliderRow label={t("fontSize")} max={32} min={14} onChange={(value) => void setFontSize(value)} value={fontSize} />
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
      </div>
      <CustomThemeRow enabled={customTheme} />
    </>
  )
}

function GeneralPane() {
  const autoCheckUpdates = useWorkspace((state) => state.autoCheckUpdates)
  return (
    <>
      <h3>{t("settingsGeneral")}</h3>
      <LanguageSettings />
      <GeneralOptions>
        <ToggleRow
          checked={autoCheckUpdates}
          label={t("autoCheckUpdates")}
          onChange={(value) => void setAutoCheckUpdates(value)}
        />
      </GeneralOptions>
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
    case "keys": return <KeySettings />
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
  const initialTarget = useRef(useWorkspace.getState().settingsTarget)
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
    if (initialTarget.current === "spellcheck" && section === "editor" && !query) {
      const select = node.querySelector<HTMLSelectElement>("[data-spelling-settings] select")
      select?.scrollIntoView({ block: "center" })
      select?.focus({ preventScroll: true })
      return
    }
    initialTarget.current = undefined
    node.scrollTop = 0
    const search = query.trim().toLowerCase()
    const fontSearch = search && [t("customFont"), t("importFont")].some(label => label.toLowerCase().includes(search))
    const term = search === t("spellLanguage").toLowerCase() ? t("spellcheck").toLowerCase()
      : fontSearch ? t("editorFont").toLowerCase() : search
    if (!term) return
    const targets = [...node.querySelectorAll<HTMLElement>(
      ".settings-label, .custom-theme-actions button, .language-settings button, .settings-ai-block-head button, .settings-row button, .settings-row label, .settings-row option",
    )]
    const text = (el: HTMLElement) => (el.textContent || el.getAttribute("aria-label") || "").trim().toLowerCase()
    const hit = targets.find(el => text(el) === term) ?? targets.find(el => text(el).includes(term))
    if (!hit) return
    const row = hit.closest<HTMLElement>(".settings-row, .settings-ai-block") ?? hit
    matched.current = row
    row.dataset.searchHit = "true"
    const anchor = hit.closest("select") ?? hit
    anchor.scrollIntoView({ block: "center" })
    return () => { delete row.dataset.searchHit }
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
          <div className="settings-search">
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <circle cx="10" cy="10" r="6.5" /><path d="m15 15 5 5" />
            </svg>
            <input
              aria-label={t("settingsSearchPlaceholder")}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("settingsSearchPlaceholder")}
              onKeyDown={event => {
                if (event.nativeEvent.isComposing || event.keyCode === 229 || event.key !== "Enter") return
                event.preventDefault()
                const row = matched.current
                const control = row?.matches("button:enabled") ? row : row?.querySelector<HTMLElement>("button.is-on:not(:disabled), input:checked:not(:disabled)")
                  ?? row?.querySelector<HTMLElement>("input:not(:disabled), select:not(:disabled), textarea:not(:disabled), button:not(.settings-help):not(:disabled)")
                control?.focus()
              }}
              type="search"
              value={query}
            />
          </div>
          <CloseButton className="settings-close" onClick={close} />
        </header>
        <div className="settings-body">
          <nav className="settings-nav">
            {visibleSections.map((item) => (
              <button
                className={section === item.id ? "is-on" : undefined}
                key={item.id}
                aria-current={section === item.id ? "page" : undefined}
                onClick={() => useWorkspace.getState().setSettingsSection(item.id)}
                type="button"
              >
                <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none"
                  stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                  <path d={sectionIcons[item.id]} />
                </svg>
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
