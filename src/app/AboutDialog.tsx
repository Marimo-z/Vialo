import { CloseButton } from "../shared/ui/CloseButton"
import { getVersion } from "@tauri-apps/api/app"
import { useEffect, useState } from "react"
import brandMark from "../assets/brand/vialo-mark.svg?raw"
import { api } from "../shared/api"
import { t } from "../shared/i18n"
import { LINKS } from "../features/workspace/links"
import { useWorkspace } from "../features/workspace/store"
import { useDialogFocus } from "../shared/ui/useDialogFocus"

const AUTHOR = "Marimo-z"

function platformLabel() {
  const ua = navigator.userAgent
  if (/Mac/i.test(ua)) return "for macOS"
  if (/Win/i.test(ua)) return "for Windows (x64)"
  if (/Linux/i.test(ua)) return "for Linux"
  return ""
}

export function AboutDialog() {
  const open = useWorkspace((state) => state.aboutOpen)
  const localeEpoch = useWorkspace((state) => state.localeEpoch)
  const [version, setVersion] = useState("…")

  const close = () => useWorkspace.getState().setAboutOpen(false)
  const dialog = useDialogFocus<HTMLDivElement>(open, close)

  useEffect(() => {
    if (!open) return
    void getVersion()
      .then(setVersion)
      .catch(() => setVersion("1.0.0"))
  }, [open])

  if (!open) return null
  void localeEpoch

  return (
    <div
      className="dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target !== event.currentTarget) return
        event.preventDefault()
        close()
      }}
    >
      <div
        aria-label={t("about")}
        aria-modal="true"
        className="dialog about-dialog"
        ref={dialog}
        role="dialog"
        tabIndex={-1}
      >
        <CloseButton
          className="about-close"
          data-dialog-initial
          onClick={close} />

        <div className="about-hero">
          <span className="about-icon" aria-hidden="true" dangerouslySetInnerHTML={{ __html: brandMark }} />
          <div className="about-hero-copy">
            <div className="about-title-row">
              <h2 className="about-name">Vialo</h2>
              {platformLabel() ? <span className="about-platform">{platformLabel()}</span> : null}
            </div>
            <p className="about-credit">
              <span>{t("aboutMadeWith")}</span>
              <span aria-hidden="true" className="about-heart">
                ♥
              </span>
              <span>{t("aboutBy")}</span>
              <button className="about-link" onClick={() => void api.openExternal(LINKS.author)} type="button">
                {AUTHOR}
              </button>
            </p>
          </div>
        </div>

        <p className="about-meta">
          <span>
            {t("aboutVersion")} {version}
          </span>
          <span aria-hidden="true" className="about-star">
            ☆
          </span>
          <button className="about-link" onClick={() => void api.openExternal(LINKS.website)} type="button">
            {t("aboutWebsite")}
          </button>
          <span aria-hidden="true" className="about-star">
            ☆
          </span>
          <button className="about-link" onClick={() => void api.openExternal(LINKS.github)} type="button">
            GitHub
          </button>
        </p>
      </div>
    </div>
  )
}
