import { useState } from "react"
import { getVersion } from "@tauri-apps/api/app"
import { api } from "../../shared/api"
import {
  languageChoices, languagePacks, languageTemplate, localeNativeLabel, packChoice, parsePack, t,
  type LanguagePack,
} from "../../shared/i18n"
import { setLocale } from "./prefs"
import { useWorkspace } from "../workspace/store"
import { SelectRow } from "./SettingsFields"

export function LanguageSettings() {
  const locale = useWorkspace(state => state.locale)
  const pack = languagePacks.get(locale)
  const id = locale.slice("custom:".length)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState("")
  const [pending, setPending] = useState<LanguagePack | "remove">()

  async function run(task: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setNotice("")
    try {
      await task()
    } catch (error) {
      setNotice(error instanceof Error ? error.message : t("packError"))
    } finally {
      setBusy(false)
    }
  }

  async function install(next: LanguagePack) {
    const choice = packChoice(next)
    await api.manageLanguage(choice.slice("custom:".length), "write", JSON.stringify(next, null, 2))
    languagePacks.set(choice, next)
    setPending(undefined)
    await setLocale(choice)
    setNotice(t("packDone"))
  }

  async function importPack() {
    const text = await api.languageDialog(t("packImport"))
    if (text == null) return
    const next = parsePack(text)
    if (languagePacks.has(packChoice(next))) setPending(next)
    else await install(next)
  }

  async function exportPack() {
    const template = languageTemplate(await getVersion())
    if (await api.languageDialog(t("packExport"), JSON.stringify(template, null, 2)) != null) {
      setNotice(t("packDone"))
    }
  }

  async function reload() {
    const text = await api.manageLanguage(id, "read")
    const next = parsePack(text ?? "")
    if (packChoice(next) !== locale) throw new Error(t("packMismatch"))
    languagePacks.set(locale, next)
    await setLocale(locale)
    setNotice(t("packDone"))
  }

  async function confirm() {
    if (pending === "remove" && pack) {
      await api.manageLanguage(id, "remove")
      languagePacks.delete(locale)
      setPending(undefined)
      await setLocale(pack.fallback)
    } else if (pending && pending !== "remove") await install(pending)
  }

  return <fieldset className="language-settings" disabled={busy}>
    <SelectRow label={t("systemLanguage")} hint={t("localeHint")} value={locale}
      options={languageChoices().map(id => ({ id, label: localeNativeLabel(id) }))}
      onChange={value => { setPending(undefined); setNotice(""); void setLocale(value) }} />
    <div className="settings-actions">
      {pending ? <>
        <span>{pending === "remove" ? t("packDelete") : t("packReplace")} {pending === "remove" ? pack?.name : pending.name}</span>
        <button type="button" onClick={() => { setPending(undefined); setNotice("") }}>{t("cancel")}</button>
        <button type="button" onClick={() => void run(confirm)}>{t("confirm")}</button>
      </> : <>
        <button type="button" onClick={() => void run(importPack)}>{t("packImport")}</button>
        <button type="button" onClick={() => void run(exportPack)}>{t("packExport")}</button>
        {pack && <>
          <button type="button" onClick={() => void run(async () => {
            await api.manageLanguage(id, "folder")
          })}>{t("packFolder")}</button>
          <button type="button" onClick={() => void run(reload)}>{t("packReload")}</button>
          <button type="button" onClick={() => { setNotice(""); setPending("remove") }}>{t("packRemove")}</button>
        </>}
      </>}
    </div>
    {pack && !pending && <small>vialo-{id}.json · {t("packHint")}</small>}
    {notice && <small role="status">{notice}</small>}
  </fieldset>
}
