import { useEffect, useState } from "react"
import { createPortal } from "react-dom"
import { t } from "../../shared/i18n"
import { rectFromEvent, type MenuAnchor } from "../../shared/lib/placeMenu"
import { encodingIds, encodingLabel, type TextEncoding } from "../../shared/textFiles"
import { FloatingMenu } from "../../shared/ui/FloatingMenu"
import { useWorkspace } from "../workspace/store"
import { changeEncoding } from "../workspace/workspace"
import "./encodingMenu.css"

const languages: Partial<Record<TextEncoding, string>> = {
  gbk: "简体中文", gb18030: "简体中文", big5: "繁體中文",
  shift_jis: "日本語", "euc-jp": "日本語", "euc-kr": "한국어",
}

export function EncodingMenu({ encoding = "utf8", readOnly }: { encoding?: TextEncoding; readOnly: boolean }) {
  const canRead = useWorkspace(s => !!s.tabs.find(tab => tab.id === s.activeId)?.path)
  const dirty = useWorkspace(s => !!s.activeId && !!s.dirty[s.activeId])
  const [anchor, setAnchor] = useState<MenuAnchor | null>(null)
  const [reopen, setReopen] = useState(true)
  const reading = canRead && (readOnly || reopen)
  const blocked = reading && dirty
  const label = encodingLabel(encoding)
  useEffect(() => {
    if (!anchor) return
    const close = () => setAnchor(null)
    window.addEventListener("resize", close)
    return () => window.removeEventListener("resize", close)
  }, [anchor])

  if (!canRead && readOnly) return <span className="status-meta">{label}</span>
  return <>
    <button type="button" className="status-chip status-encoding" aria-expanded={!!anchor}
      onClick={event => {
        setReopen(canRead && !dirty)
        setAnchor(rectFromEvent(event.currentTarget))
      }}>
      {label}
      <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
        <path d="M2 6.5 5 3.5 8 6.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
    {anchor && createPortal(
      <FloatingMenu className="encoding-menu" anchor={anchor} minWidth={246} prefer="above" onClose={() => setAnchor(null)}>
        <div className="encoding-actions" onKeyDown={event => {
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return
          event.preventDefault()
          const next = event.key === "ArrowLeft"
          setReopen(next)
          event.currentTarget.querySelectorAll("button")[next ? 0 : 1]?.focus()
        }}>
          {canRead && !readOnly ? <>
            <button type="button" aria-pressed={reading} data-tip={t("reopenEncoding")} onClick={() => setReopen(true)}>{t("encodingReopen")}</button>
            <button type="button" aria-pressed={!reading} data-tip={t("convertEncoding")} onClick={() => setReopen(false)}>{t("encodingConvert")}</button>
          </> : <span>{t(reading ? "reopenEncoding" : "convertEncoding")}</span>}
        </div>
        {blocked && <div className="encoding-warning" role="status">{t("saveFirst")}</div>}
        <div className="encoding-list" role="group" aria-label={t(reading ? "reopenEncoding" : "convertEncoding")}>
          {encodingIds.map(id => (
            <button key={id} type="button" disabled={blocked || id === encoding}
              aria-current={id === encoding || undefined}
              onClick={() => {
                setAnchor(null)
                void changeEncoding(id, reading)
              }}>
              <span aria-hidden="true">{id === encoding ? "✓" : ""}</span>
              {encodingLabel(id)}
              <small>{id === "windows-1252" ? t("encodingWestern") : id === "windows-1251" ? t("encodingCyrillic") : languages[id]}</small>
            </button>
          ))}
        </div>
      </FloatingMenu>, document.body)}
  </>
}
