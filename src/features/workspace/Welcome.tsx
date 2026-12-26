import { t } from "../../shared/i18n"
import { newUntitled, openFile, openFolder } from "./workspace"

export function Welcome() {
  const mod = /mac/i.test(navigator.platform) ? "⌘" : "Ctrl"
  const actions = [
    { label: t("newFile"), keys: [mod, "N"], run: newUntitled,
      icon: <>
        <path d="M13 5H5Q3 5 3 7v12q0 2 2 2h12q2 0 2-2v-8" />
        <path stroke="var(--accent)" d="M9 15l1-4 8.5-8.5a2.12 2.12 0 0 1 3 3L13 14z" />
      </>,
    },
    { label: t("openFile"), keys: [mod, "O"], run: openFile,
      icon: <>
        <path d="M14 2H6Q4 2 4 4v16q0 2 2 2h12q2 0 2-2V8z M14 2v6h6" />
        <path stroke="var(--accent)" d="M8 12h8m-8 4h5" />
      </>,
    },
    { label: t("openFolder"), keys: [mod, "Shift", "O"], run: openFolder,
      icon: <>
        <path d="M2 11V6q0-2 2-2h5l2.5 3H20q2 0 2 2v2" />
        <path stroke="var(--accent)" d="M2 11h20v7q0 2-2 2H4q-2 0-2-2z" />
      </>,
    },
  ]
  return (
    <section className="welcome" aria-labelledby="welcome-title">
      <div className="welcome-sheet">
        <h1 id="welcome-title" aria-label="Vialo">
          VIAL<svg className="welcome-flask" viewBox="0 0 92 70" aria-hidden="true">
            <path d="M79-9 68.43 1.57A10 10 0 0 1 61.36 4.5H26A21.5 21.5 0 0 0 4.5 26v18
                     A21.5 21.5 0 0 0 26 65.5h40A21.5 21.5 0 0 0 87.5 44V30.64
                     A10 10 0 0 1 90.43 23.57L101 13"
              stroke="currentColor" strokeWidth="9" fill="none" />
            <path d="M75-13 105 17" stroke="var(--accent)" strokeWidth="9" strokeLinecap="round" />
            <path fill="var(--accent)" d="M16 36Q16 34 18 34C30 34 39 38 46 44C53 38 62 34 74 34Q76 34 76 36V44
                     A10 10 0 0 1 66 54H26A10 10 0 0 1 16 44Z" />
            <circle fill="var(--accent)" cx="46" cy="26" r="5" />
          </svg>
        </h1>
        <div className="welcome-actions">
          {actions.map(({ label, keys, run, icon }) => (
            <button type="button" key={keys.join("+")} onClick={() => void run()}
              aria-keyshortcuts={keys.join("+").replace("⌘", "Meta").replace("Ctrl", "Control")}>
              <svg viewBox="0 0 24 24" aria-hidden="true">{icon}</svg>
              <span>{label}</span>
              <span className="welcome-keys" aria-hidden="true">{keys.map(key => <kbd key={key}>{key}</kbd>)}</span>
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}
