import { useEffect, useMemo, useState } from "react"
import brandMark from "../../assets/brand/vialo-mark.svg?raw"
import { t, welcomeTaglines } from "../../shared/i18n"
import { useWorkspace } from "./store"
import { newUntitled, openFile, openFolder } from "./workspace"
import { IconEdit } from "../../shared/ui/icons"

const TYPE_MS = 56
const HOLD_MS = 2200
const DELETE_MS = 28
const GAP_MS = 380

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
}

function WelcomeTagline() {
  const locale = useWorkspace((state) => state.locale)
  const localeEpoch = useWorkspace((state) => state.localeEpoch)
  const phrases = useMemo(() => welcomeTaglines(), [locale, localeEpoch])
  const [text, setText] = useState(phrases[0] ?? "")
  const [typing, setTyping] = useState(true)

  useEffect(() => {
    if (!phrases.length) return
    if (prefersReducedMotion()) {
      setText(phrases[0])
      setTyping(false)
      return
    }

    let cancelled = false
    let timer = 0
    let index = 0
    let buffer = ""

    const wait = (ms: number) =>
      new Promise<void>((resolve) => {
        timer = window.setTimeout(resolve, ms)
      })

    const run = async () => {
      while (!cancelled) {
        const phrase = phrases[index % phrases.length] ?? ""
        setTyping(true)
        buffer = ""
        setText("")
        for (const char of phrase) {
          if (cancelled) return
          buffer += char
          setText(buffer)
          const pause = /[。！？.!?]/.test(char) ? 180 : /[，、：；,;:]/.test(char) ? 90 : 0
          await wait(TYPE_MS + pause)
        }
        if (cancelled) return
        setTyping(false)
        await wait(HOLD_MS)
        if (cancelled) return
        setTyping(true)
        while (buffer.length) {
          if (cancelled) return
          buffer = buffer.slice(0, -1)
          setText(buffer)
          await wait(DELETE_MS)
        }
        if (cancelled) return
        await wait(GAP_MS)
        index += 1
      }
    }

    void run()
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [phrases])

  // Reserve height for the longest line so the action list does not jump.
  const reserve = phrases.reduce((longest, phrase) => (phrase.length > longest.length ? phrase : longest), "")

  return (
    <p className="welcome-tagline" aria-live="polite">
      <span className="welcome-tagline-reserve" aria-hidden="true">
        {reserve}
      </span>
      <span className="welcome-tagline-live">
        {text}
        <span className={typing ? "welcome-caret" : "welcome-caret is-idle"} aria-hidden="true" />
      </span>
    </p>
  )
}

export function Welcome() {
  const localeEpoch = useWorkspace((state) => state.localeEpoch)
  void localeEpoch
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
        <h1 id="welcome-title">
          <span className="welcome-mark" aria-hidden="true" dangerouslySetInnerHTML={{ __html: brandMark }} />
          Vialo
        </h1>
        <WelcomeTagline />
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
