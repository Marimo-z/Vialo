import type { ContentWidth, LineEndingChoice, LocaleChoice, ThemeChoice } from "../api"
import { editorBridge } from "../editor/bridge"
import { t, type Key } from "../i18n"
import { useWorkspace } from "../store"
import {
  clearRecentRoots,
  persistPreference,
  setAutoSave,
  setBlockMath,
  setContentWidth,
  setAutoPair,
  setCustomTheme,
  setDefaultLineEnding,
  setExportBareHtml,
  setFontSize,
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

type Section = "file" | "editor" | "image" | "markdown" | "export" | "appearance" | "general"

const SECTIONS: { id: Section; label: Key }[] = [
  { id: "file", label: "settingsFile" },
  { id: "editor", label: "settingsEditor" },
  { id: "image", label: "settingsImage" },
  { id: "markdown", label: "settingsMarkdown" },
  { id: "export", label: "settingsExport" },
  { id: "appearance", label: "settingsAppearance" },
  { id: "general", label: "settingsGeneral" },
]

function ChoiceRow<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: { id: T; label: string }[]
  onChange: (value: T) => void
}) {
  return (
    <div className="settings-row">
      <span className="settings-label">{label}</span>
      <div className="settings-choices">
        {options.map((option) => (
          <button
            className={option.id === value ? "is-on" : undefined}
            key={String(option.id)}
            onClick={() => onChange(option.id)}
            type="button"
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  )
}

function ToggleRow({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string
  hint?: string
  checked: boolean
  onChange: (value: boolean) => void
}) {
  return (
    <div className="settings-row">
      <span className="settings-label">{label}</span>
      <label className="settings-toggle">
        <input checked={checked} onChange={(event) => onChange(event.target.checked)} type="checkbox" />
        {hint ? <span className="settings-hint">{hint}</span> : null}
      </label>
    </div>
  )
}

function FilePane() {
  const autoSave = useWorkspace((state) => state.autoSave)
  const recentCount = useWorkspace((state) => state.recentRoots.length)
  return (
    <>
      <h3>{t("settingsFile")}</h3>
      <ChoiceRow
        label={t("saveMode")}
        onChange={(value) => void setAutoSave(value === "auto")}
        options={[
          { id: "manual", label: t("manualSave") },
          { id: "auto", label: t("autoSave") },
        ]}
        value={autoSave ? "auto" : "manual"}
      />
      <div className="settings-row">
        <span className="settings-label">{t("recent")}</span>
        <div className="settings-actions">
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
        </div>
      </div>
    </>
  )
}

function EditorPaneSettings() {
  const toolbarVisible = useWorkspace((state) => state.toolbarVisible)
  const focusMode = useWorkspace((state) => state.focusMode)
  const typewriterMode = useWorkspace((state) => state.typewriterMode)
  const defaultLineEnding = useWorkspace((state) => state.defaultLineEnding)
  const autoPair = useWorkspace((state) => state.autoPair)
  const smartPaste = useWorkspace((state) => state.smartPaste)
  return (
    <>
      <h3>{t("settingsEditor")}</h3>
      <ChoiceRow
        label={t("lineEnding")}
        onChange={(value) => void setDefaultLineEnding(value)}
        options={[
          { id: "auto" as LineEndingChoice, label: t("lineEndingAuto") },
          { id: "lf" as LineEndingChoice, label: "LF" },
          { id: "crlf" as LineEndingChoice, label: "CRLF" },
        ]}
        value={defaultLineEnding}
      />
      <ToggleRow checked={autoPair} label={t("autoPair")} onChange={(value) => void setAutoPair(value)} />
      <ToggleRow checked={smartPaste} label={t("smartPaste")} onChange={(value) => void setSmartPaste(value)} />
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
        label={t("focusMode")}
        onChange={(value) => {
          useWorkspace.getState().setFocusMode(value)
          void persistPreference()
        }}
      />
      <ToggleRow
        checked={typewriterMode}
        label={t("typewriterMode")}
        onChange={(value) => {
          useWorkspace.getState().setTypewriterMode(value)
          editorBridge.current?.setTypewriter(value)
          void persistPreference()
        }}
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
      <ToggleRow
        checked={openExportFolder}
        label={t("openExportFolder")}
        onChange={(value) => void setOpenExportFolder(value)}
      />
      <ToggleRow
        checked={exportBareHtml}
        label={t("exportBareHtml")}
        onChange={(value) => void setExportBareHtml(value)}
      />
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
        onChange={(value) => void setPreferRelativeImages(value)}
      />
      <ToggleRow
        checked={imageDotSlash}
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

function AppearancePane() {
  const theme = useWorkspace((state) => state.theme)
  const fontSize = useWorkspace((state) => state.fontSize)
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
      <ChoiceRow
        label={t("fontSize")}
        onChange={(value) => void setFontSize(value)}
        options={[
          { id: 16, label: "16" },
          { id: 19, label: "19" },
          { id: 21, label: "21" },
          { id: 24, label: "24" },
        ]}
        value={fontSize}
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
  return (
    <>
      <h3>{t("settingsGeneral")}</h3>
      <ChoiceRow
        label={t("menuLanguage")}
        onChange={(value) => void setLocale(value)}
        options={[
          { id: "system" as LocaleChoice, label: t("localeSystem") },
          { id: "zh" as LocaleChoice, label: t("localeZh") },
          { id: "en" as LocaleChoice, label: t("localeEn") },
        ]}
        value={locale}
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
    case "general":
      return <GeneralPane />
  }
}

export function SettingsPanel() {
  const open = useWorkspace((state) => state.settingsOpen)
  const section = useWorkspace((state) => state.settingsSection)

  if (!open) return null

  return (
    <div
      className="dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) useWorkspace.getState().setSettingsOpen(false)
      }}
    >
      <div className="dialog settings-dialog" role="dialog">
        <header className="settings-header">
          <h2>{t("settings")}</h2>
          <button
            aria-label={t("close")}
            className="settings-close"
            onClick={() => useWorkspace.getState().setSettingsOpen(false)}
            type="button"
          >
            ×
          </button>
        </header>
        <div className="settings-body">
          <nav className="settings-nav">
            {SECTIONS.map((item) => (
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
            <SectionBody section={section} />
          </div>
        </div>
      </div>
    </div>
  )
}
