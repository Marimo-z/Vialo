import { useEffect, useMemo, useRef, useState } from "react"
import { isTauri } from "@tauri-apps/api/core"
import { chooseDictionary, loadDictionaries, useDictionary } from "../editor/spelling"
import { editorBridge } from "../editor/bridge"
import { htmlLang, t } from "../i18n"
import { setSpellcheck } from "../prefs"
import { useWorkspace } from "../store"
import { SelectRow } from "./SettingsFields"
import { IconTipButton } from "./Tip"

function options(languages: string[]) {
  const names = new Intl.DisplayNames([htmlLang()], { type: "language" })
  return [{ id: "", label: t("spellSystem") }, ...languages.map(id => {
    try { return { id, label: names.of(id.split("-x-")[0]) || id } }
    catch { return { id, label: id } }
  })]
}

function select(id: string) {
  if (id !== "off") chooseDictionary(id)
  void setSpellcheck(id !== "off")
}

export function SpellingPreference() {
  const { languages, language } = useDictionary()
  if (!languages.length) return null
  return <SelectRow label={t("spellLanguage")} value={language} options={options(languages)} onChange={select} />
}

export function SpellingButton() {
  const enabled = useWorkspace(state => state.spellcheck)
  const { language, languages } = useDictionary()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const focusTrigger = () => root.current?.querySelector<HTMLButtonElement>(".spelling-toggle")?.focus()
  useEffect(() => {
    if (!isTauri()) return
    void loadDictionaries().then(() => {
      if (useWorkspace.getState().spellcheck) editorBridge.current?.setSpellcheck(true)
    })
  }, [])
  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener("pointerdown", outside, true)
    const popup = root.current?.querySelector<HTMLElement>(".spelling-popup")
    if (popup) {
      const bounds = popup.getBoundingClientRect()
      popup.style.transform = "translateX(" + (Math.max(0, 6 - bounds.left) - Math.max(0, bounds.right + 6 - innerWidth)) + "px)"
    }
    root.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus()
    return () => document.removeEventListener("pointerdown", outside, true)
  }, [open])
  const locale = htmlLang()
  const items = useMemo(() => [...options(languages), { id: "off", label: t("spellOff") }], [languages, locale])
  const current = enabled ? language : "off"
  return <div ref={root} className="spelling-control" onBlur={e => {
    if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false)
  }} onKeyDown={e => {
    if (e.key === "Escape") { setOpen(false); focusTrigger() }
  }}>
    <IconTipButton tipEnabled={!open} className={"spelling-toggle" + (enabled ? " is-on" : "")}
      aria-expanded={open} aria-label={t("spellcheck")} onClick={() => setOpen(!open)}
      tip={enabled ? t("spellcheck") + " · " + items.find(item => item.id === current)?.label : t("spellcheck")}>
      <svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M2 14 6.5 3 11 14M4 10h5M11 16l2 2 5-6"/>
      </svg>
    </IconTipButton>
    {open && <div className="spelling-popup" role="group" aria-label={t("spellcheck")}>
      <strong>{t("spellcheck")}</strong>
      {items.map(({id,label}) => <button type="button" key={id} aria-pressed={current === id}
        onClick={() => { select(id); setOpen(false); focusTrigger() }}>
        <span>{label}</span>{id && id !== "off" && <small>{id}</small>}
      </button>)}
      {enabled && !language && <small>{t("spellNative")}</small>}
      <button type="button" onClick={() => {
        setOpen(false)
        useWorkspace.getState().setSettingsOpen(true, "editor")
      }}>{t("preferences")}…</button>
    </div>}
  </div>
}
