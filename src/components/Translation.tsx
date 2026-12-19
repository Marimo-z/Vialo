import { useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { editorSnapshot } from "../ai/apply"
import { useAiSession } from "../ai/session"
import { currentLang, t } from "../i18n"
import { Select } from "./Select"

const targets = ["简体中文", "繁體中文", "English", "日本語", "한국어", "Français", "Deutsch", "Español", "Português", "Italiano", "Русский", "العربية"]
const preference = "vialo.translation.target"

export function Translation({onClose}: {onClose: () => void}) {
  const zh = currentLang().startsWith("zh")
  const dialog = useRef<HTMLDialogElement>(null)
  const [target,setTarget] = useState(() => {
    try { return localStorage.getItem(preference) || (zh ? "English" : "简体中文") }
    catch { return "English" }
  })
  const [custom,setCustom] = useState("")
  const language = target || custom.trim()
  const selected = !!editorSnapshot().selection.trim()
  useEffect(() => { dialog.current?.showModal() }, [])
  function prepare() {
    if (!language) return
    try { localStorage.setItem(preference, language) } catch { /* optional */ }
    const session = useAiSession.getState()
    session.setContextMode(selected ? "selection" : "document")
    session.setInput(zh
      ? "自动识别原文语言，翻译为" + language + "。保留 Markdown 结构、代码、公式及链接地址，仅输出译文。"
      : "Detect the source language and translate into " + language + ". Preserve Markdown structure, code, math and link URLs. Return only the translation.")
    dialog.current?.close()
  }
  return createPortal(<dialog ref={dialog} onClose={onClose} className="version-history translation" aria-label={t("aiTranslate")}>
    <header><strong>{t("aiTranslate")}</strong><button onClick={()=>dialog.current?.close()}>{t("cancel")}</button></header>
    <p>{zh ? "自动识别原文语言" : "Auto-detect source"} · {t(selected ? "aiContextSelection" : "aiContextDocument")}</p>
    <label>{zh ? "目标语言" : "Target language"}
      <Select value={target} onChange={e=>setTarget(e.target.value)}>
        {Array.from(new Set([...targets,target])).filter(Boolean).map(lang=><option key={lang}>{lang}</option>)}
        <option value="">{zh ? "其他语言…" : "Other…"}</option>
      </Select>
    </label>
    {!target && <input autoFocus placeholder={zh ? "输入语言" : "Language"} value={custom} onChange={e=>setCustom(e.target.value)} />}
    <footer><button className="tool-primary" disabled={!language} onClick={prepare}>{zh ? "填入指令" : "Prepare prompt"}</button></footer>
  </dialog>,document.body)
}
