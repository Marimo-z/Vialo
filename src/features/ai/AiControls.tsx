import type { Ref } from "react"
import { useAiSession } from "./session"
import type { AiContextMode, AiMode, AiPolishKind } from "./types"
import { t } from "../../shared/i18n"

const modeIcons = {
  chat: "M6 18l-4 3 1.4-5A9 9 0 1 1 6 18Z M8 10h8 M8 14h5",
  write: "M15 5l4 4 M4 16 17 3a2 2 0 0 1 3 3L7 19l-4 1Z M12 20h9",
  polish: "M10 4Q11 12 19 13Q11 14 10 22Q9 14 1 13Q9 12 10 4Z M19 2v6 M16 5h6",
}

export function AiControls({ referencesOpen, chapterAction }: {
  referencesOpen: boolean
  chapterAction: Ref<HTMLButtonElement>
}) {
  const mode = useAiSession(state => state.mode)
  const busy = useAiSession(state => state.busy)
  const chapter = useAiSession(state => state.chapter)
  const contextMode = useAiSession(state => state.contextMode)
  const polishKind = useAiSession(state => state.polishKind)
  const modes: { id: AiMode; label: string }[] = [
    { id: "chat", label: t("aiChat") },
    { id: "write", label: t("aiWrite") },
    { id: "polish", label: t("aiPolish") },
  ]
  const contexts: { id: AiContextMode; label: string }[] = [
    { id: "selection", label: t("aiContextSelection") },
    { id: "paragraph", label: t("aiParagraph") },
    { id: "section", label: t("aiCurrentSection") },
    { id: "document", label: t("aiContextDocument") },
    { id: "none", label: t("aiContextNone") },
  ]
  const polishKinds: { id: AiPolishKind; label: string }[] = [
    { id: "polish", label: t("aiPolishDefault") },
    { id: "concise", label: t("aiPolishConcise") },
    { id: "formal", label: t("aiPolishFormal") },
    { id: "expand", label: t("aiPolishExpand") },
    { id: "fix", label: t("aiPolishFix") },
  ]

  return <>
    <div className="ai-mode-row">
      {modes.map((item) => (
        <button
          disabled={busy}
          aria-pressed={mode === item.id}
          className={mode === item.id ? "is-on" : undefined}
          key={item.id}
          onClick={() => useAiSession.getState().setMode(item.id)}
          type="button"
        >
          <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none"
            stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <path d={modeIcons[item.id]} />
          </svg>
          {item.label}
        </button>
      ))}
    </div>

    {!referencesOpen && !chapter && mode !== "polish" ? (
      <div className="ai-chip-row ai-context-options">
        {contexts.map((item) => (
          <button
            className={contextMode === item.id ? "is-on" : undefined}
            disabled={busy}
            aria-pressed={contextMode === item.id}
            key={item.id}
            onClick={() => useAiSession.getState().setContextMode(item.id)}
            type="button"
          >
            {item.label}
          </button>
        ))}
      </div>
    ) : null}

    {mode === "polish" ? (
      <div className="ai-chip-row ai-context-options">
        {polishKinds.map((item, index) => (
          <button
            className={polishKind === item.id ? "is-on" : undefined}
            ref={index === 0 ? chapterAction : undefined}
            disabled={busy}
            aria-pressed={polishKind === item.id}
            key={item.id}
            onClick={() => useAiSession.setState({ polishKind: item.id })}
            type="button"
          >
            {item.label}
          </button>
        ))}
      </div>
    ) : null}
  </>
}
