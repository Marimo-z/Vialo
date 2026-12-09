import type { EditorView } from "@codemirror/view"
import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { editorBridge, type ContextMenuInfo } from "../editor/bridge"
import { filterCodeLanguages } from "../editor/codeLanguages"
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
} from "../editor/format"
import { renderMarkdown } from "../export/markdown"
import { t } from "../i18n"
import { anchorFromPoint, placeFlyout, placeMenu } from "../lib/placeMenu"

type SubMenu = "copy" | "heading" | "insert" | "language" | null

async function writeClipboard(text: string) {
  await navigator.clipboard.writeText(text)
}

async function readClipboard(): Promise<string> {
  return navigator.clipboard.readText()
}

function selectedText(): string {
  const view = editorBridge.current?.view
  if (!view) return ""
  const selection = view.state.selection.main
  return view.state.doc.sliceString(selection.from, selection.to)
}

function run(action: () => void, close: () => void) {
  action()
  close()
  editorBridge.current?.view?.focus()
}

export function EditorContextMenu() {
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
      if (event.key === "Escape") setMenu(null)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [menu])

  useEffect(() => {
    if (menu && sub === "language") window.setTimeout(() => langInput.current?.focus(), 0)
  }, [menu, sub])

  if (!menu) return null

  const view = editorBridge.current?.view
  const heading = view ? currentHeadingLevel(view) : 0
  const languages = filterCodeLanguages(langQuery)
  const close = () => setMenu(null)

  function withView(action: (current: EditorView) => void) {
    if (!view) return
    run(() => action(view), close)
  }

  async function copyMarkdown() {
    const text = selectedText() || view?.state.doc.toString() || ""
    await writeClipboard(text)
    close()
  }

  async function copyHtml() {
    const text = selectedText() || view?.state.doc.toString() || ""
    await writeClipboard(renderMarkdown(text))
    close()
  }

  async function copyPlain() {
    await writeClipboard(selectedText() || view?.state.doc.toString() || "")
    close()
  }

  async function pastePlain() {
    if (!view) return
    const text = await readClipboard()
    const selection = view.state.selection.main
    view.dispatch({
      changes: { from: selection.from, to: selection.to, insert: text },
      selection: { anchor: selection.from + text.length },
    })
    close()
    view.focus()
  }

  function cut() {
    withView((current) => {
      const selection = current.state.selection.main
      const text = current.state.doc.sliceString(selection.from, selection.to)
      void writeClipboard(text)
      current.dispatch({ changes: { from: selection.from, to: selection.to, insert: "" } })
    })
  }

  function copy() {
    void writeClipboard(selectedText()).then(close)
  }

  function paste() {
    void readClipboard().then((text) => {
      if (!view) return
      const selection = view.state.selection.main
      view.dispatch({
        changes: { from: selection.from, to: selection.to, insert: text },
        selection: { anchor: selection.from + text.length },
      })
      close()
      view.focus()
    })
  }

  function removeSelection() {
    withView((current) => {
      const selection = current.state.selection.main
      if (selection.empty) return
      current.dispatch({ changes: { from: selection.from, to: selection.to, insert: "" } })
    })
  }

  function pickLanguage(language: string) {
    if (!menu) return
    const fence = menu.fence
    withView((current) => {
      if (fence) {
        setFenceLanguage(current, fence, language === "plaintext" ? "" : language)
        return
      }
      insertCodeBlock(current, language === "plaintext" ? "" : language)
    })
  }

  function pickImage() {
    const input = document.createElement("input")
    input.type = "file"
    input.accept = "image/*"
    input.onchange = () => {
      const file = input.files?.[0]
      if (file) editorBridge.onImage(file)
      close()
    }
    input.click()
  }

  return (
    <>
      <button aria-label={t("close")} className="menu-backdrop" onClick={close} type="button" />
      <div className={`ctx-menu origin-${box.origin}`} ref={root} style={{ left: box.left, top: box.top }}>
        <div className="ctx-icons" onMouseEnter={() => setSub(null)}>
          <button onClick={cut} title={t("cut")} type="button">
            <IconCut />
          </button>
          <button onClick={copy} title={t("copy")} type="button">
            <IconCopy />
          </button>
          <button onClick={() => void paste()} title={t("paste")} type="button">
            <IconPaste />
          </button>
          <button onClick={removeSelection} title={t("delete")} type="button">
            <IconDelete />
          </button>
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
              <button onClick={() => void copyMarkdown()} type="button">
                <span>{t("copyAsMarkdown")}</span>
                <kbd>Ctrl+Shift+C</kbd>
              </button>
              <button onClick={() => void copyHtml()} type="button">
                {t("copyAsHtml")}
              </button>
              <button onClick={() => void copyPlain()} type="button">
                {t("copyAsPlain")}
              </button>
              <div className="ctx-sep" />
              <button onClick={() => void pastePlain()} type="button">
                <span>{t("pasteAsPlain")}</span>
                <kbd>Ctrl+Shift+V</kbd>
              </button>
            </div>
          ) : null}
        </div>

        <div className="ctx-sep" />

        <div className="ctx-format" onMouseEnter={() => setSub(null)}>
          <button onClick={() => withView(toggleBold)} title={t("bold")} type="button">
            <strong>B</strong>
          </button>
          <button onClick={() => withView(toggleItalic)} title={t("italic")} type="button">
            <em>I</em>
          </button>
          <button onClick={() => withView(toggleStrike)} title={t("strike")} type="button">
            <s>S</s>
          </button>
          <button onClick={() => withView(toggleInlineCode)} title={t("inlineCode")} type="button">
            {"</>"}
          </button>
          <button onClick={() => withView(insertLink)} title={t("insertLink")} type="button">
            <IconLink />
          </button>
          <button onClick={() => withView(toggleQuote)} title={t("quote")} type="button">
            ”
          </button>
          <button onClick={() => withView(toggleOrdered)} title={t("orderedList")} type="button">
            1.
          </button>
          <button onClick={() => withView(toggleBullet)} title={t("bulletList")} type="button">
            •
          </button>
          <button onClick={() => withView(toggleTask)} title={t("taskList")} type="button">
            [ ]
          </button>
        </div>

        <div className="ctx-sep" />

        <div className="ctx-row">
          <button
            className={sub === "heading" ? "is-open" : undefined}
            onMouseEnter={() => setSub("heading")}
            type="button"
          >
            <span>{heading ? t(`heading${heading}` as "heading1") : t("paragraph")}</span>
            <span className="ctx-arrow">›</span>
          </button>
          {sub === "heading" ? (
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
                <span>{t("paragraph")}</span>
                <kbd>Ctrl+0</kbd>
              </button>
            </div>
          ) : null}
        </div>

        <div className="ctx-row">
          <button
            className={sub === "insert" ? "is-open" : undefined}
            onMouseEnter={() => setSub("insert")}
            type="button"
          >
            <span>{t("insert")}</span>
            <span className="ctx-arrow">›</span>
          </button>
          {sub === "insert" ? (
            <div className="ctx-sub" ref={subRef}>
              <button onClick={pickImage} type="button">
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
                onMouseEnter={() => setSub("language")}
                type="button"
              >
                <span>{t("codeLanguage")}</span>
                <span className="ctx-arrow">›</span>
              </button>
              {sub === "language" ? (
                <div className="ctx-sub ctx-lang" ref={subRef}>
                  <input
                    onChange={(event) => setLangQuery(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" && languages[0]) {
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

function IconLink() {
  return (
    <svg aria-hidden="true" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="1.7" viewBox="0 0 16 16">
      <path d="M7 8.5a2.5 2.5 0 0 0 3.6.2l1.4-1.4a2.5 2.5 0 1 0-3.5-3.5L7.8 4.5" />
      <path d="M9 7.5a2.5 2.5 0 0 0-3.6-.2L4 8.7a2.5 2.5 0 1 0 3.5 3.5l.7-.7" />
    </svg>
  )
}
