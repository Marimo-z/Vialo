import type { EditorView } from "@codemirror/view"
import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { ignoreSpelling } from "./spelling"
import { editorSnapshot } from "../ai/apply"
import { useAiSession } from "../ai/session"
import { ALERT_KINDS, insertAlert, type AlertKind } from "./alerts"
import { editorBridge, type ContextMenuInfo } from "./bridge"
import { setAiPanelOpen } from "../settings/prefs"
import { activeReadOnly, useWorkspace } from "../workspace/store"
import { filterCodeLanguages } from "./codeLanguages"
import {
  clearHeading,
  currentHeadingLevel,
  insertCodeBlock,
  insertFootnote,
  insertHorizontalRule,
  insertLink,
  insertLinkReference,
  insertMathBlock,
  insertParagraphAbove,
  insertParagraphBelow,
  insertTable,
  insertToc,
  insertYamlFrontMatter,
  setFenceLanguage,
  setHeading,
  toggleBold,
  toggleBullet,
  toggleInlineCode,
  toggleItalic,
  toggleOrdered,
  toggleQuote,
  toggleStrike,
  toggleTask,
  type FenceInfo,
} from "./format"
import { t, type Key } from "../../shared/i18n"
import { anchorFromPoint, placeFlyout, placeMenu } from "../../shared/lib/placeMenu"
import { TipButton } from "../../shared/ui/Tip"
import {
  IconAlert,
  IconBold,
  IconBullet,
  IconCodeBlock,
  IconImage,
  IconInlineCode,
  IconItalic,
  IconLink,
  IconMath,
  IconOrdered,
  IconQuote,
  IconRule,
  IconStrike,
  IconTable,
  IconTask,
} from "./toolbarIcons"

type SubMenu = "spelling" | "copy" | "heading" | "insert" | "alert" | "language" | null

const ALERT_KEYS: Record<AlertKind, Key> = {
  NOTE: "alertNote",
  TIP: "alertTip",
  IMPORTANT: "alertImportant",
  WARNING: "alertWarning",
  CAUTION: "alertCaution",
}

function run(action: () => void, close: () => void) {
  action()
  close()
  editorBridge.current?.view?.focus()
}

export function EditorContextMenu() {
  const aiBusy = useAiSession((state) => state.busy)
  const [menu, setMenu] = useState<ContextMenuInfo | null>(null)
  const [sub, setSub] = useState<SubMenu>(null)
  const [langQuery, setLangQuery] = useState("")
  const root = useRef<HTMLDivElement>(null)
  const subRef = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState<{ left: number; top: number; origin: "top" | "bottom" }>({
    left: 0,
    top: 0,
    origin: "top",
  })
  const langInput = useRef<HTMLInputElement>(null)
  const readOnlyMode = useWorkspace(activeReadOnly)

  useEffect(() => {
    editorBridge.onContextMenu = (info) => {
      setSub(null)
      setLangQuery(info.fence?.info ?? "")
      setMenu(info)
    }
    return () => {
      editorBridge.onContextMenu = () => undefined
    }
  }, [])

  useLayoutEffect(() => {
    if (!menu || !root.current) return
    const rect = root.current.getBoundingClientRect()
    const next = placeMenu(anchorFromPoint(menu.x, menu.y), rect.width, rect.height, "below")
    setBox((prev) =>
      prev.left === next.left && prev.top === next.top && prev.origin === next.origin ? prev : next,
    )
  }, [menu])

  useLayoutEffect(() => {
    if (!sub || !subRef.current || !root.current) return
    const panel = subRef.current
    const row = panel.closest(".ctx-row")
    const trigger = row?.querySelector(":scope > button") ?? row?.querySelector("button")
    if (!(trigger instanceof HTMLElement)) return
    panel.style.visibility = "hidden"
    panel.style.left = "0px"
    panel.style.top = "0px"
    const size = panel.getBoundingClientRect()
    const next = placeFlyout(trigger.getBoundingClientRect(), size.width, size.height, 10)
    panel.style.left = `${next.left}px`
    panel.style.top = `${next.top}px`
    panel.style.visibility = "visible"
  }, [sub, menu, box, langQuery])

  useEffect(() => {
    if (!menu) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing || event.defaultPrevented) return
      event.preventDefault()
      if (sub) {
        subRef.current?.closest(".ctx-row")?.querySelector<HTMLButtonElement>("button")?.focus()
        setSub(null)
      } else {
        setMenu(null)
        editorBridge.current?.view?.focus()
      }
    }
    const onBlur = () => setMenu(null)
    window.addEventListener("blur", onBlur)
    window.addEventListener("keydown", onKey)
    return () => {
      window.removeEventListener("blur", onBlur)
      window.removeEventListener("keydown", onKey)
    }
  }, [menu, sub])

  useEffect(() => {
    if (!menu || sub !== "language") return
    const timer = window.setTimeout(() => langInput.current?.focus(), 0)
    return () => window.clearTimeout(timer)
  }, [menu, sub])

  if (!menu) return null

  const view = editorBridge.current?.view
  const heading = view ? currentHeadingLevel(view) : 0
  const languages = filterCodeLanguages(langQuery)
  const close = () => setMenu(null)
  const locked = readOnlyMode

  function withView(action: (current: EditorView) => void) {
    if (!view || locked) return
    run(() => action(view), close)
  }

  const spelling = locked ? undefined : menu.spelling
  function suggestion(word: string) {
    return <button key={word} type="button" onClick={() => withView(current => {
      if (!spelling || current.state.doc !== spelling.doc || current.state.readOnly) return
      current.dispatch({ changes: { from: spelling.from, to: spelling.to, insert: word }, userEvent: "input.replace" })
    })}>{word}</button>
  }

  function pickLanguage(language: string) {
    if (!menu || locked) return
    const fence = menu.fence
    withView((current) => {
      if (fence) {
        setFenceLanguage(current, fence, language === "plaintext" ? "" : language)
        return
      }
      insertCodeBlock(current, language === "plaintext" ? "" : language)
    })
  }

  function removeSelection() {
    withView((current) => {
      const selection = current.state.selection.main
      if (selection.empty) return
      current.dispatch({ changes: { from: selection.from, to: selection.to, insert: "" } })
    })
  }

  return (
    <>
      <button aria-label={t("close")} className="menu-backdrop" onClick={() => { close(); view?.focus() }} type="button" />
      <div
        className={`ctx-menu origin-${box.origin}${locked ? " is-readonly" : ""}`}
        ref={root}
        style={{ left: box.left, top: box.top }}
      >
        {spelling && <div className="ctx-spelling">
          {spelling.suggestions.length > 0 && <div className="ctx-stack" onMouseEnter={() => setSub(null)}>
            {suggestion(spelling.suggestions[0])}
          </div>}
          <div className="ctx-row">
            <button type="button" aria-expanded={sub === "spelling"}
              className={sub === "spelling" ? "is-open" : undefined}
              onMouseEnter={() => setSub("spelling")}
              onClick={() => setSub("spelling")}>
              <span>{t(spelling.suggestions.length ? "spellMore" : "spellcheck")}</span>
              <span className="ctx-arrow" aria-hidden="true">›</span>
            </button>
            {sub === "spelling" && <div className="ctx-sub" ref={subRef}>
              {spelling.suggestions.slice(1).map(suggestion)}
              {spelling.suggestions.length > 1 && <div className="ctx-sep" />}
              <button type="button" onClick={() => withView(current => ignoreSpelling(current, spelling, "once"))}>{t("spellOnce")}</button>
              <button type="button" onClick={() => withView(current => ignoreSpelling(current, spelling, "document"))}>{t("spellAll")}</button>
              <button type="button" onClick={() => withView(current => ignoreSpelling(current, spelling, "personal"))}>{t("spellAdd")}</button>
            </div>}
          </div>
          <div className="ctx-sep" />
        </div>}
        <div className="ctx-icons" onMouseEnter={() => setSub(null)}>
          <TipButton
            disabled={locked}
            onClick={() => {
              if (locked) return
              editorBridge.current?.cut()
              close()
            }}
            tip={t("cut")}
          >
            <IconCut />
          </TipButton>
          <TipButton
            onClick={() => {
              editorBridge.current?.copy()
              close()
            }}
            tip={t("copy")}
          >
            <IconCopy />
          </TipButton>
          <TipButton
            disabled={locked}
            onClick={() => {
              if (locked) return
              editorBridge.current?.paste()
              close()
            }}
            tip={t("paste")}
          >
            <IconPaste />
          </TipButton>
          <TipButton disabled={locked} onClick={removeSelection} tip={t("delete")}>
            <IconDelete />
          </TipButton>
        </div>

        <div className="ctx-sep" />

        <div className="ctx-row">
          <button
            className={sub === "copy" ? "is-open" : undefined}
            onMouseEnter={() => setSub("copy")}
            type="button"
          >
            <span>{t("copyPasteAs")}</span>
            <span className="ctx-arrow">›</span>
          </button>
          {sub === "copy" ? (
            <div className="ctx-sub" ref={subRef}>
              <button
                onClick={() => {
                  editorBridge.current?.copyAsMarkdown()
                  close()
                }}
                type="button"
              >
                <span>{t("copyAsMarkdown")}</span>
                <kbd>Ctrl+Shift+C</kbd>
              </button>
              <button
                onClick={() => {
                  editorBridge.current?.copyAsHtml()
                  close()
                }}
                type="button"
              >
                {t("copyAsHtml")}
              </button>
              <button
                onClick={() => {
                  editorBridge.current?.copyAsPlain()
                  close()
                }}
                type="button"
              >
                {t("copyAsPlain")}
              </button>
              <div className="ctx-sep" />
              <button
                disabled={locked}
                onClick={() => {
                  if (locked) return
                  editorBridge.current?.pasteAsPlain()
                  close()
                }}
                type="button"
              >
                <span>{t("pasteAsPlain")}</span>
                <kbd>Ctrl+Shift+V</kbd>
              </button>
            </div>
          ) : null}
        </div>

        <div className="ctx-sep" />

        <div className="ctx-stack" onMouseEnter={() => setSub(null)}>
          <button
            disabled={locked || aiBusy}
            onClick={() => {
              if (useAiSession.getState().busy) return
              const snapshot = editorSnapshot()
              if (!snapshot.selection.trim()) {
                useWorkspace.getState().setToast(t("aiNoSelection"))
                close()
                return
              }
              setAiPanelOpen(true)
              void useAiSession.getState().runPolish("polish", snapshot)
              close()
            }}
            type="button"
          >
            <span>{t("aiPolish")}</span>
          </button>
        </div>

        <div className="ctx-sep" />

        <div className="ctx-stack" onMouseEnter={() => setSub(null)}>
          <button
            disabled={locked}
            onClick={() => {
              if (locked) return
              editorBridge.current?.moveLineUp()
              close()
            }}
            type="button"
          >
            <span>{t("moveLineUp")}</span>
            <kbd>Alt+↑</kbd>
          </button>
          <button
            disabled={locked}
            onClick={() => {
              if (locked) return
              editorBridge.current?.moveLineDown()
              close()
            }}
            type="button"
          >
            <span>{t("moveLineDown")}</span>
            <kbd>Alt+↓</kbd>
          </button>
        </div>

        <div className="ctx-sep" />

        <div className="ctx-format" onMouseEnter={() => setSub(null)}>
          <TipButton disabled={locked} onClick={() => withView(toggleBold)} tip={t("bold")}>
            <IconBold />
          </TipButton>
          <TipButton disabled={locked} onClick={() => withView(toggleItalic)} tip={t("italic")}>
            <IconItalic />
          </TipButton>
          <TipButton disabled={locked} onClick={() => withView(toggleStrike)} tip={t("strike")}>
            <IconStrike />
          </TipButton>
          <TipButton disabled={locked} onClick={() => withView(toggleInlineCode)} tip={t("inlineCode")}>
            <IconInlineCode />
          </TipButton>
          <TipButton disabled={locked} onClick={() => withView(insertLink)} tip={t("insertLink")}>
            <IconLink />
          </TipButton>
          <TipButton disabled={locked} onClick={() => withView(toggleQuote)} tip={t("quote")}>
            <IconQuote />
          </TipButton>
          <TipButton disabled={locked} onClick={() => withView(toggleBullet)} tip={t("bulletList")}>
            <IconBullet />
          </TipButton>
          <TipButton disabled={locked} onClick={() => withView(toggleOrdered)} tip={t("orderedList")}>
            <IconOrdered />
          </TipButton>
          <TipButton disabled={locked} onClick={() => withView(toggleTask)} tip={t("taskList")}>
            <IconTask />
          </TipButton>
          <TipButton disabled={locked} onClick={() => withView(insertTable)} tip={t("insertTable")}>
            <IconTable />
          </TipButton>
          <TipButton disabled={locked} onClick={() => withView((current) => insertCodeBlock(current))} tip={t("insertCodeBlock")}>
            <IconCodeBlock />
          </TipButton>
          <TipButton disabled={locked} onClick={() => withView(insertMathBlock)} tip={t("insertMathBlock")}>
            <IconMath />
          </TipButton>
          <TipButton
            disabled={locked}
            onClick={() => {
              if (locked) return
              editorBridge.current?.pickImage()
              close()
            }}
            tip={t("insertImage")}
          >
            <IconImage />
          </TipButton>
          <TipButton disabled={locked} onClick={() => withView(insertHorizontalRule)} tip={t("horizontalRule")}>
            <IconRule />
          </TipButton>
          <TipButton disabled={locked} onClick={() => withView((current) => insertAlert(current, "NOTE"))} tip={t("alertBox")}>
            <IconAlert />
          </TipButton>
        </div>

        <div className="ctx-sep" />

        <div className="ctx-row">
          <button
            className={sub === "heading" ? "is-open" : undefined}
            disabled={locked}
            onMouseEnter={() => {
              if (!locked) setSub("heading")
            }}
            type="button"
          >
            <span>{heading ? t(`heading${heading}` as "heading1") : t("paragraph")}</span>
            <span className="ctx-arrow">›</span>
          </button>
          {sub === "heading" && !locked ? (
            <div className="ctx-sub" ref={subRef}>
              {[1, 2, 3, 4, 5, 6].map((level) => (
                <button key={level} onClick={() => withView((current) => setHeading(current, level))} type="button">
                  <span>
                    {heading === level ? "✓ " : ""}
                    {t(`heading${level}` as "heading1")}
                  </span>
                  <kbd>Ctrl+{level}</kbd>
                </button>
              ))}
              <div className="ctx-sep" />
              <button onClick={() => withView(clearHeading)} type="button">
                <span>
                  {heading === 0 ? "✓ " : ""}
                  {t("paragraph")}
                </span>
                <kbd>Ctrl+0</kbd>
              </button>
            </div>
          ) : null}
        </div>

        <div className="ctx-row">
          <button
            className={sub === "alert" ? "is-open" : undefined}
            disabled={locked}
            onMouseEnter={() => {
              if (!locked) setSub("alert")
            }}
            type="button"
          >
            <span>{t("alertBox")}</span>
            <span className="ctx-arrow">›</span>
          </button>
          {sub === "alert" && !locked ? (
            <div className="ctx-sub" ref={subRef}>
              {ALERT_KINDS.map((kind) => (
                <button key={kind} onClick={() => withView((current) => insertAlert(current, kind))} type="button">
                  {t(ALERT_KEYS[kind])}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <div className="ctx-row">
          <button
            className={sub === "insert" ? "is-open" : undefined}
            disabled={locked}
            onMouseEnter={() => {
              if (!locked) setSub("insert")
            }}
            type="button"
          >
            <span>{t("insert")}</span>
            <span className="ctx-arrow">›</span>
          </button>
          {sub === "insert" && !locked ? (
            <div className="ctx-sub" ref={subRef}>
              <button
                onClick={() => {
                  editorBridge.current?.pickImage()
                  close()
                }}
                type="button"
              >
                <span>{t("insertImage")}</span>
                <kbd>Ctrl+Shift+I</kbd>
              </button>
              <div className="ctx-sep" />
              <button onClick={() => withView(insertFootnote)} type="button">
                {t("insertFootnote")}
              </button>
              <button onClick={() => withView(insertLinkReference)} type="button">
                {t("insertLinkReference")}
              </button>
              <button onClick={() => withView(insertHorizontalRule)} type="button">
                {t("horizontalRule")}
              </button>
              <button onClick={() => withView(insertTable)} type="button">
                <span>{t("insertTable")}</span>
                <kbd>Ctrl+T</kbd>
              </button>
              <button
                onClick={() => {
                  setSub("language")
                  setLangQuery("")
                }}
                type="button"
              >
                <span>{t("insertCodeBlock")}</span>
                <kbd>Ctrl+Shift+K</kbd>
              </button>
              <button onClick={() => withView(insertMathBlock)} type="button">
                <span>{t("insertMathBlock")}</span>
                <kbd>Ctrl+Shift+M</kbd>
              </button>
              <button onClick={() => withView(insertToc)} type="button">
                {t("insertToc")}
              </button>
              <button onClick={() => withView(insertYamlFrontMatter)} type="button">
                {t("insertYamlFrontMatter")}
              </button>
              <div className="ctx-sep" />
              <button onClick={() => withView(insertParagraphAbove)} type="button">
                {t("insertParagraphAbove")}
              </button>
              <button onClick={() => withView(insertParagraphBelow)} type="button">
                {t("insertParagraphBelow")}
              </button>
            </div>
          ) : null}
        </div>

        {menu.fence || sub === "language" ? (
          <>
            <div className="ctx-sep" />
            <div className="ctx-row">
              <button
                className={sub === "language" ? "is-open" : undefined}
                disabled={locked}
                onMouseEnter={() => {
                  if (!locked) setSub("language")
                }}
                type="button"
              >
                <span>{t("codeLanguage")}</span>
                <span className="ctx-arrow">›</span>
              </button>
              {sub === "language" && !locked ? (
                <div className="ctx-sub ctx-lang" ref={subRef}>
                  <input
                    onChange={(event) => setLangQuery(event.target.value)}
                    onKeyDown={(event) => {
                      if (!event.nativeEvent.isComposing && event.keyCode !== 229 && event.key === "Enter" && languages[0]) {
                        event.preventDefault()
                        pickLanguage(languages[0])
                      }
                    }}
                    placeholder={t("codeLanguagePlaceholder")}
                    ref={langInput}
                    value={langQuery}
                  />
                  <div className="ctx-lang-list">
                    {languages.map((language) => (
                      <button key={language} onClick={() => pickLanguage(language)} type="button">
                        {language}
                        {menu.fence && normalizeInfo(menu.fence) === language ? " ✓" : ""}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          </>
        ) : null}
      </div>
    </>
  )
}

function normalizeInfo(fence: FenceInfo): string {
  const info = fence.info.trim().toLowerCase()
  return info || "plaintext"
}

function IconCut() {
  return (
    <svg aria-hidden="true" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="1.7" viewBox="0 0 16 16">
      <circle cx="4.5" cy="4.5" r="1.8" />
      <circle cx="4.5" cy="11.5" r="1.8" />
      <path d="M6 5.5 13 12M6 10.5 13 4" />
    </svg>
  )
}

function IconCopy() {
  return (
    <svg aria-hidden="true" fill="none" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.7" viewBox="0 0 16 16">
      <rect height="9" rx="1.5" width="8" x="5.5" y="2.5" />
      <path d="M3.5 5.5h-1v8h8v-1" />
    </svg>
  )
}

function IconPaste() {
  return (
    <svg aria-hidden="true" fill="none" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.7" viewBox="0 0 16 16">
      <path d="M5.5 3.5h5v2h-5z" />
      <rect height="9" rx="1.5" width="9" x="3.5" y="4.5" />
    </svg>
  )
}

function IconDelete() {
  return (
    <svg aria-hidden="true" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" viewBox="0 0 16 16">
      <path d="M3.5 5h9" />
      <path d="M6 5V3.5h4V5" />
      <path d="M5 5.5l.6 7h4.8l.6-7" />
    </svg>
  )
}
