import brandMark from "../assets/brand/vialo-mark.svg"
import { t } from "../i18n"
import { newUntitled, openFile, openFolder } from "../workspace"
import { IconEdit } from "./icons"

export function Welcome() {
  const mod = /mac/i.test(navigator.platform) ? "⌘" : "Ctrl"
  const actions = [
    { label: t("newFile"), keys: [mod, "N"], run: newUntitled, icon: <IconEdit /> },
    { label: t("openFile"), keys: [mod, "O"], run: openFile, icon: <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 1.8h5l3 3v9.4H4z M9 2v3h3 M6.2 8h3.5 M6.2 10.5h3.5" /></svg> },
    { label: t("openFolder"), keys: [mod, "Shift", "O"], run: openFolder, icon: <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 5V3.5h4l1.5 1.6H14v7.5H2z M2.3 7.1H14" /></svg> },
  ]
  return (
    <section className="welcome" aria-labelledby="welcome-title">
      <div className="welcome-sheet">
        <p className="welcome-kicker">{t("writingSpace")}</p>
        <h1 id="welcome-title"><img src={brandMark} alt="" />Vialo</h1>
        <p className="welcome-tagline">{t("tagline")}</p>
        <div className="welcome-actions">
          {actions.map(({ label, keys, run, icon }) => (
            <button type="button" key={keys.join("+")} onClick={() => void run()}>
              {icon}<span>{label}</span>
              <span className="welcome-keys" aria-hidden="true">{keys.map(key => <kbd key={key}>{key}</kbd>)}</span>
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}
