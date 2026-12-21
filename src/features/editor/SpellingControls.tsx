import { useEffect, useMemo, useRef, useState } from "react"
import { isTauri } from "@tauri-apps/api/core"
import { chooseDictionary, loadDictionaries, removePersonalWord, selectedDictionary, useDictionary } from "./spelling"
import { editorBridge } from "./bridge"
import { htmlLang, t } from "../../shared/i18n"
import { setSpellcheck } from "../settings/prefs"
import { useWorkspace } from "../workspace/store"
import { SelectRow } from "../settings/SettingsFields"
import { IconTipButton } from "../../shared/ui/Tip"

function options(languages: string[]) {
  if (!languages.length) return []
  const names = new Intl.DisplayNames([htmlLang()], { type: "language" })
  return [{ id: "", label: t("spellSmart") }, ...languages.map(id => {
    try { return { id, label: names.of(id.split("-x-")[0].replace("_", "-")) || id } }
    catch { return { id, label: id } }
  })]
}

function select(id: string) {
  if (id !== "off") chooseDictionary(id)
  void setSpellcheck(id !== "off")
}

function useSpellingOptions() {
  const enabled = useWorkspace(state => state.spellcheck)
  const { languages, language } = useDictionary()
  const locale = htmlLang()
  const items = useMemo(() => [
    ...options(languages).slice(0, languages.length === 1 ? 1 : undefined),
    { id: "off", label: t("spellOff") },
  ], [languages, locale])
  const available = selectedDictionary()
  const current = enabled && available ? (languages.length === 1 ? "" : language) : "off"
  return { items, current, available }
}

export function SpellingPreference() {
  const { items, current, available } = useSpellingOptions()
  const personal = useDictionary(state => state.personal)
  return <div data-spelling-settings>
    <SelectRow label={t("spellcheck")} value={current} options={items} onChange={select}
      hint={t(available ? "spellcheckHint" : "spellUnavailable")} disabled={!available} />
    {personal.length > 0 && <details className="spelling-words">
      <summary>{t("spellPersonal")} ({personal.length})</summary>
      <div>{personal.map(word => <button type="button" key={word} aria-label={t("spellRemove") + " " + word}
        onClick={() => removePersonalWord(word, editorBridge.current?.view)}>{word} ×</button>)}</div>
    </details>}
  </div>
}

export function SpellingButton() {
  const { items, current, available } = useSpellingOptions()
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
  return <div ref={root} className="spelling-control" onBlur={e => {
    if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false)
  }} onKeyDown={e => {
    if (e.key === "Escape") { setOpen(false); focusTrigger() }
  }}>
    <IconTipButton tipEnabled={!open} className={"spelling-toggle" + (current !== "off" ? " is-on" : "")}
      aria-expanded={open} aria-label={t("spellcheck")} onClick={() => setOpen(!open)}
      tip={current !== "off" ? t("spellcheck") + " · " + items.find(item => item.id === current)?.label : t("spellcheck")}>
      <svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M2 14 6.5 3 11 14M4 10h5M11 16l2 2 5-6"/>
      </svg>
    </IconTipButton>
    {open && <div className="spelling-popup" role="group" aria-label={t("spellcheck")}>
      <strong>{t("spellcheck")}</strong>
      {items.map(({id,label}) => <button type="button" key={id} aria-pressed={current === id}
        onClick={() => { select(id); setOpen(false); focusTrigger() }}>
        <span>{label}</span>{id !== "off" && <small>{id || selectedDictionary(true)}</small>}
      </button>)}
      {!available && <small>{t("spellUnavailable")}</small>}
      <button type="button" onClick={() => {
        setOpen(false)
        useWorkspace.getState().setSettingsOpen(true, "editor", "spellcheck")
      }}>{t("preferences")}…</button>
    </div>}
  </div>
}
