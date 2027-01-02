import { useEffect, useState, type ReactNode } from "react"
import { open } from "@tauri-apps/plugin-dialog"
import { errorMessage } from "../../shared/api"
import { t, type Key } from "../../shared/i18n"
import { storePreference } from "../../shared/portable"
import { useWorkspace } from "../workspace/store"
import { formatLabel, formats, optionsFor, papers, saveOptions, type Options, type Section } from "./formats"
import { pdfKey } from "./pdfPreferences"
import { pandoc, type Tool } from "./runExport"
import { ToggleRow, SelectRow } from "../settings/SettingsFields"
import { Select } from "../../shared/ui/Select"
import { IconClose, IconRefresh } from "../../shared/ui/icons"
import "./exportSettings.css"

function ToolSettings() {
  const [tool, setTool] = useState<Tool | null>(null)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState("")
  async function check(action: string) {
    setBusy(true)
    setError("")
    try {
      const result = await pandoc(action)
      if (result || action !== "choose") setTool(result)
    } catch (e) { setError(errorMessage(e)) }
    finally { setBusy(false) }
  }
  useEffect(() => { void check("detect") }, [])
  return <fieldset className="export-tool" disabled={busy}>
    <legend>Pandoc</legend>
    <div className="export-status" role="status" data-ready={!!tool && !busy}>
      {busy ? t("expBusy") : tool ? tool.version : t("expNotFound")}
    </div>
    {!busy && tool && <div className="export-path">{tool.path}</div>}
    {error && <p role="alert">{error}</p>}
    <div className="settings-actions">
      <button onClick={() => void check("detect")}><IconRefresh />{t("expCheck")}</button>
      <button onClick={() => void check("choose")}>{t("expChoose")}</button>
      {!tool && <button className="export-download" onClick={() => void check("download")}>{t("expDownload")}</button>}
    </div>
  </fieldset>
}

export function ExportSettings({ general, pdf }: { general: ReactNode; pdf: ReactNode }) {
  const [section, select] = useState<Section>("general")
  const [reset, remount] = useState(0)
  const [, refresh] = useState(0)
  const o = optionsFor(section)
  function change(patch?: Partial<Options>) {
    try {
      saveOptions(section, patch)
      if (!patch && section === "pdf") storePreference(pdfKey, null)
      if (!patch) remount(n => n + 1)
      else refresh(n => n + 1)
    } catch { useWorkspace.getState().setToast(t("pdfSettingsError")) }
  }
  const toggle = (key: keyof Options, label: Key) =>
    <ToggleRow key={key} label={t(label)} checked={!!o[key]} onChange={checked => change({ [key]: checked })} />
  const choice = (key: keyof Options, label: Key, items: Record<string, string>) =>
    <SelectRow label={t(label)} value={String(o[key])}
      options={Object.entries(items).map(([id, label]) => ({ id, label }))}
      onChange={value => change({ [key]: typeof o[key] === "number" ? +value : value })} />
  const numeric = (key: keyof Options, label: Key, min: number, max: number) =>
    <label className={section === "pdf" ? "export-margin" : "settings-row"} key={key}>
      <span className="settings-label">{t(label)}</span>
      <input type="number" min={min} max={max} defaultValue={Number(o[key])} onBlur={e => {
        const n = Math.min(max, Math.max(min, Math.round(+e.target.value)))
        e.target.value = String(n)
        change({ [key]: n })
      }}/>
    </label>
  const file = (key: "cover" | "reference", label: Key) => <div className="settings-row">
    <span className="settings-label">{t(label)}</span>
    <div className="settings-actions export-file">
      <button data-tip={o[key]} aria-label={t(label) + " · " + (o[key] || t("expChoose"))} onClick={async () => {
        const path = await open({ filters: [{ name: t(label), extensions: key === "cover" ? ["png","jpg","jpeg"] : [section] }] })
        if (path) change({ [key]: path })
      }}>{o[key].split(/[\\/]/).pop() || t("expChoose")}</button>
      {o[key] && <button data-tip={t("expReset")} aria-label={t("expReset")} onClick={() => change({ [key]: "" })}><IconClose /></button>}
    </div>
  </div>
  const sections: Section[] = ["general", ...formats]
  return <div className="export-settings">
    <div className="export-grid">
      <nav aria-label={t("settingsExport")}>{sections.map(id => <button key={id} type="button"
        data-tip={formatLabel(id)} aria-pressed={section === id} onClick={() => select(id)}>{formatLabel(id)}</button>)}</nav>
      <div className="export-heading">
        <h3>{formatLabel(section)}</h3>
        <Select className="export-picker" aria-label={t("settingsExport")} value={section}
          onChange={e => select(e.target.value as Section)}>
          {sections.map(id => <option key={id} value={id}>{formatLabel(id)}</option>)}
        </Select>
        {section !== "general" && <button type="button" onClick={() => change()} data-tip={t("expReset")}>
          <IconRefresh />{t("pdfReset")}
        </button>}
      </div>
      <section key={section + reset} aria-label={formatLabel(section)}>
        {section === "general" && <>{general}<ToolSettings /></>}
        {section === "pdf" && <>
          {choice("paper","pdfPaper",Object.fromEntries(Object.keys(papers).map(k => [k,k])))}
          <div className="settings-row" role="group" aria-label={t("pdfMargins")}>
            <span className="settings-label">{t("pdfMargins")} (mm)</span>
            <div className="export-margins">
              {numeric("top","pdfTop",10,50)}{numeric("bottom","pdfBottom",10,50)}
              {numeric("left","pdfLeft",10,50)}{numeric("right","pdfRight",10,50)}
            </div>
          </div>
          {toggle("chapters","expChapters")}
          {pdf}
        </>}
        {section === "html" && choice("theme","menuTheme",{ light:t("themeLight"), dark:t("themeDark"), system:t("pdfFollow") })}
        {section === "bare" && toggle("sourceMath","expSource")}
        {["html","bare"].includes(section) && toggle("embed","expEmbed")}
        {section === "png" && <>{toggle("paged","expPaged")}
          {choice("width","expWidth",{960:"960 px",1440:"1440 px",1920:"1920 px",2560:"2560 px"})}
          <label className="settings-row"><span className="settings-label">{t("expBg")}</span>
            <span className="export-color">{o.background.toUpperCase()}<input type="color" value={o.background} onChange={e => change({background:e.target.value})}/></span></label></>}
        {["docx","odt"].includes(section) && file("reference","expRef")}
        {["docx","odt","latex"].includes(section) && toggle("toc","expToc")}
        {["docx","latex"].includes(section) && toggle("numbered","expNumbers")}
        {["rtf","epub"].includes(section) && <>
          <label className="settings-row"><span className="settings-label">{t("expTitle")}</span><input type="text" value={o.title} onChange={e => change({title:e.target.value})}/></label>
          <label className="settings-row"><span className="settings-label">{t("expAuthor")}</span><input type="text" value={o.author} onChange={e => change({author:e.target.value})}/></label></>}
        {section === "epub" && <>{file("cover","expCover")}{numeric("level","expLevel",1,6)}</>}
        {section === "latex" && toggle("standalone","expFull")}
        {["mediawiki","rst","textile"].includes(section) && <>{toggle("copyImages","expCopy")}
          {toggle("wrap","expWrap")}{o.wrap && numeric("columns","expCols",20,240)}</>}
        {section === "opml" && toggle("notes","expNotes")}
        {section !== "general" && <div className="settings-group">
          {choice("after","afterExport",{inherit:t("expDefault"),none:t("expNone"),folder:t("openExportFolder"),file:t("expOpen")})}
        </div>}
      </section>
    </div>
  </div>
}
