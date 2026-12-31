import { useShortcut } from "../../app/keybindings"
import { canTableAction, findTableAt, tableAction } from "./tableOps"
import type { EditorView } from "@codemirror/view"
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react"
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
import { IconPlus } from "../../shared/ui/icons"
import { TipButton } from "../../shared/ui/Tip"
import {
  IconAi, IconParagraph, IconList, IconHeading,
  IconAlert, IconAlertNote, IconAlertTip, IconAlertImportant, IconAlertWarning, IconAlertCaution,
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

const quickActions = [
  ["bold", toggleBold, IconBold],
  ["italic", toggleItalic, IconItalic],
  ["strike", toggleStrike, IconStrike],
  ["inlineCode", toggleInlineCode, IconInlineCode],
  ["insertLink", insertLink, IconLink],
  ["bulletList", toggleBullet, IconBullet],
  ["orderedList", toggleOrdered, IconOrdered],
  ["taskList", toggleTask, IconTask],
  ["quote", toggleQuote, IconQuote],
  ["horizontalRule", insertHorizontalRule, IconRule],
] as const

function glyph(path: string) {
  return <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round">
    <path d={path} />
  </svg>
}

const actionIcons: Partial<Record<Key, ReactNode>> = {
  pasteAsPlain: glyph("M5 4H3v10h10V4h-2M5 2h6v3H5zM6 8h4M8 8v4"),
  selectAll: glyph("M2 5V2h3M11 2h3v3M14 11v3h-3M5 14H2v-3M5 5h6v6H5z"),
  moveLineUp: glyph("M8 13V3M3 8l5-5 5 5"),
  moveLineDown: glyph("M8 3v10M3 8l5 5 5-5"),
  copyAsPlain: glyph("M3 5V3h10v2M8 3v10M6 13h4"),
  copyAsMarkdown: glyph("M2 12V4l3 4 3-4v8M12 4v8m-2-2 2 2 2-2"),
  copyAsHtml: <IconInlineCode />,
  paragraph: <IconParagraph />,
  insertFootnote: glyph("M2 3h6M5 3v10M3 13h4M11 4l2-2v6M11 8h4"),
  insertLinkReference: <IconLink />,
  insertToc: <IconList />,
  insertYamlFrontMatter: <IconCodeBlock />,
  insertParagraphAbove: glyph("M2 9h12M2 13h9M8 2v4M6 4h4"),
  insertParagraphBelow: glyph("M2 3h12M2 7h9M8 10v4M6 12h4"),
  alertNote: <IconAlertNote />, alertTip: <IconAlertTip />, alertImportant: <IconAlertImportant />,
  alertWarning: <IconAlertWarning />, alertCaution: <IconAlertCaution />,
  tableCopy: <IconCopy />,
  tableRowAbove: glyph("M2 8h12v6H2zM8 2v4M6 4h4"),
  tableRowBelow: glyph("M2 2h12v6H2zM8 10v4M6 12h4"),
  tableColLeft: glyph("M8 2h6v12H8zM2 8h4M4 6v4"),
  tableColRight: glyph("M2 2h6v12H2zM10 8h4M12 6v4"),
  tableAlignLeft: glyph("M2 3h12M2 8h7M2 13h10"),
  tableAlignCenter: glyph("M2 3h12M5 8h6M3 13h10"),
  tableAlignRight: glyph("M2 3h12M7 8h7M4 13h10"),
  tableDelRow: glyph("M2 8h12v6H2zM6 4h4"),
  tableDelCol: glyph("M2 2h6v12H2zM10 8h4"),
}

function run(action: () => void, close: () => void) {
  action()
  close()
  const view = editorBridge.current?.view
  if (!view?.contentDOM.querySelector(".vp-table-wrap .is-editing")) view?.focus()
}

export function EditorContextMenu() {
  const shortcutText = useShortcut()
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
    if (!root.current.contains(document.activeElement)) root.current.focus({ preventScroll: true })
    const rect = root.current.getBoundingClientRect()
    const next = placeMenu(anchorFromPoint(menu.x, menu.y), rect.width, rect.height, "below")
    setBox((prev) =>
      prev.left === next.left && prev.top === next.top && prev.origin === next.origin ? prev : next,
    )
  }, [menu, sub === "language"])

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
    const { left, right } = root.current.getBoundingClientRect()
    const { top, bottom } = trigger.getBoundingClientRect()
    const next = placeFlyout({ left, right, top, bottom }, size.width, size.height)
    panel.style.left = `${next.left}px`
    panel.style.top = `${next.top}px`
    panel.style.visibility = "visible"
  }, [sub, menu, box, langQuery])

  useEffect(() => {
    if (!menu) return
    const onKey = (event: KeyboardEvent) => {
      if (event.isComposing || event.defaultPrevented || !root.current) return
      const active = document.activeElement
      if (event.key !== "Escape" && active instanceof HTMLInputElement) return
      const panel = subRef.current
      const inside = !!panel?.contains(active)
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault()
        const buttons = Array.from((inside ? panel! : root.current).querySelectorAll<HTMLButtonElement>("button:enabled"))
          .filter(button => inside || !button.closest(".ctx-sub"))
        const index = buttons.findIndex(button => button === active)
        const next = index < 0 ? (event.key === "ArrowDown" ? 0 : buttons.length - 1)
          : (index + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length
        buttons[next]?.focus()
        return
      }
      if (event.key === "ArrowRight" && active instanceof HTMLButtonElement && root.current.contains(active) && active.hasAttribute("aria-expanded")) {
        event.preventDefault()
        active.click()
        requestAnimationFrame(() => subRef.current?.querySelector<HTMLButtonElement>("button:enabled")?.focus())
        return
      }
      if (event.key !== "Escape" && !(event.key === "ArrowLeft" && sub)) return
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
    window.addEventListener("keydown", onKey, true)
    return () => {
      window.removeEventListener("blur", onBlur)
      window.removeEventListener("keydown", onKey, true)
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
  const locked = readOnlyMode || !!view?.state.readOnly
  const selection = view?.state.selection.main
  const selected = selection && !selection.empty
  const table = view && menu.table ? findTableAt(view.state, view.state.selection.main.head) : null
  const prose = !view?.dom.classList.contains("is-plain") && !locked && !table && !menu.fence
  const mod = /mac/i.test(navigator.platform) ? "⌘" : "Ctrl"

  function withView(action: (current: EditorView) => void) {
    if (!view || locked) return
    run(() => action(view), close)
  }

  const spelling = locked ? undefined : menu.spelling
  function suggestion(word: string) {
    return <button key={word} type="button" onClick={() => withView(current => {
      if (!spelling || current.state.doc !== spelling.doc || current.state.readOnly) return
      current.dispatch({ changes: { from: spelling.from, to: spelling.to, insert: word }, userEvent: "input.replace" })
    })}><IconTask />{word}</button>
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

  function item(label: Key, action: () => void, shortcut = "", icon?: ReactNode, disabled = false) {
    const danger = label === "delete" || label === "tableDelRow" || label === "tableDelCol"
    return <button type="button" key={label} disabled={disabled} onClick={action} className={danger ? "ctx-danger" : undefined}
      aria-current={label === (heading ? `heading${heading}` : "paragraph") ? "true" : undefined}>
      {icon ?? actionIcons[label]}<span>{t(label)}</span>{shortcut && <kbd>{shortcutText(shortcut).replace("Ctrl", mod)}</kbd>}
    </button>
  }

  const groupIcons: Partial<Record<NonNullable<SubMenu>, ReactNode>> = {
    heading: heading ? <IconHeading level={heading} /> : <IconParagraph />,
    insert: <IconPlus />, alert: <IconAlert />, copy: <IconCopy />,
  }

  function flyout(name: NonNullable<SubMenu>, label: Key, children: ReactNode) {
    return <div className="ctx-row">
      <button type="button" aria-expanded={sub === name}
        className={sub === name ? "is-open" : undefined}
        onMouseEnter={() => setSub(name)} onClick={() => setSub(name)}>
        {groupIcons[name]}<span>{t(label)}</span><span className="ctx-arrow" aria-hidden="true">›</span>
      </button>
      {sub === name && <div className="ctx-sub" ref={subRef}>{children}</div>}
    </div>
  }

  function tableItem(label: Key, action: Parameters<typeof tableAction>[1]) {
    return item(label, () => {
      if (view) run(() => tableAction(view, action), close)
    }, "", undefined, !table || !canTableAction(table, action))
  }

  return (
    <>
      <button aria-label={t("close")} className="menu-backdrop" onClick={() => { close(); view?.focus() }} type="button" />
      <div
        tabIndex={-1}
        onScroll={event => { if (event.target === event.currentTarget) setSub(null) }}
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
              <IconTask /><span>{t(spelling.suggestions.length ? "spellMore" : "spellcheck")}</span>
              <span className="ctx-arrow" aria-hidden="true">›</span>
            </button>
            {sub === "spelling" && <div className="ctx-sub" ref={subRef}>
              {spelling.suggestions.slice(1).map(suggestion)}
              {spelling.suggestions.length > 1 && <div className="ctx-sep" />}
              <button type="button" onClick={() => withView(current => ignoreSpelling(current, spelling, "once"))}><IconRule />{t("spellOnce")}</button>
              <button type="button" onClick={() => withView(current => ignoreSpelling(current, spelling, "document"))}><IconList />{t("spellAll")}</button>
              <button type="button" onClick={() => withView(current => ignoreSpelling(current, spelling, "personal"))}><IconPlus />{t("spellAdd")}</button>
            </div>}
          </div>
          <div className="ctx-sep" />
        </div>}
        {prose && <>
          <div className="ctx-format" onMouseEnter={() => setSub(null)}>
            {quickActions.map(([label, action, Icon]) => (
              <TipButton key={label} onClick={() => withView(action)} tip={t(label)} aria-label={t(label)}>
                <Icon />
              </TipButton>
            ))}
          </div>
          <div className="ctx-sep" />
        </>}
        {table ? <>
          <div className="ctx-stack ctx-table">
            {tableItem("tableCopy", "copy")}
            {!locked && <>
              <div className="ctx-sep" />
              {tableItem("tableRowAbove", "rowAbove")}
              {tableItem("tableRowBelow", "rowBelow")}
              {tableItem("tableColLeft", "colLeft")}
              {tableItem("tableColRight", "colRight")}
              <div className="ctx-sep" />
              {tableItem("tableAlignLeft", "alignLeft")}
              {tableItem("tableAlignCenter", "alignCenter")}
              {tableItem("tableAlignRight", "alignRight")}
              <div className="ctx-sep" />
              {tableItem("tableDelRow", "delRow")}
              {tableItem("tableDelCol", "delCol")}
            </>}
          </div>
        </> : <>
          <div className="ctx-stack" onMouseEnter={() => setSub(null)}>
            {selected && !locked && item("cut", () => run(() => editorBridge.current?.cut(), close), "Ctrl+X", <IconCut />)}
            {selected && item("copy", () => run(() => editorBridge.current?.copy(), close), "Ctrl+C", <IconCopy />)}
            {!locked && item("paste", () => run(() => editorBridge.current?.paste(), close), "Ctrl+V", <IconPaste />)}
            {!locked && item("pasteAsPlain", () => run(() => editorBridge.current?.pasteAsPlain(), close), "Ctrl+Shift+V")}
          </div>
          {!view?.dom.classList.contains("is-plain") && flyout("copy", "copyAs", <>
            {item("copyAsPlain", () => run(() => editorBridge.current?.copyAsPlain(), close))}
            {item("copyAsMarkdown", () => run(() => editorBridge.current?.copyAsMarkdown(), close), "Ctrl+Shift+C")}
            {item("copyAsHtml", () => run(() => editorBridge.current?.copyAsHtml(), close))}
          </>)}
          <div className="ctx-stack" onMouseEnter={() => setSub(null)}>
            {item("selectAll", () => run(() => editorBridge.current?.selectAll(), close), "Ctrl+A")}
          </div>
          {prose && selected && <>
            <div className="ctx-sep" />
            <div className="ctx-stack" onMouseEnter={() => setSub(null)}>
              {item("aiPolish", () => {
                const snapshot = editorSnapshot()
                if (useAiSession.getState().busy || !snapshot.selection.trim()) return
                setAiPanelOpen(true)
                void useAiSession.getState().runPolish("polish", snapshot)
                close()
              }, "", <IconAi />, aiBusy || !view?.state.sliceDoc(selection.from, selection.to).trim())}
            </div>
          </>}
          {prose && <>
            <div className="ctx-sep" />
            {flyout("heading", heading ? `heading${heading}` as Key : "paragraph", <>
              {item("paragraph", () => withView(clearHeading), "Ctrl+0")}
              <div className="ctx-sep" />
              {[1,2,3,4,5,6].map(level =>
                item(`heading${level}` as Key, () => withView(current => setHeading(current, level)), "Ctrl+" + level, <IconHeading level={level} />))}
            </>)}
            <div className="ctx-stack" onMouseEnter={() => setSub(null)}>
              {item("insertTable", () => withView(insertTable), "Ctrl+T", <IconTable />)}
              {item("insertImage", () => run(() => editorBridge.current?.pickImage(), close), "Ctrl+Shift+I", <IconImage />)}
            </div>
          </>}
          {!locked && (
            <div className="ctx-row">
              <button
                className={sub === "language" ? "is-open" : undefined}
                aria-expanded={sub === "language"}
                onClick={() => setSub("language")}
                onMouseEnter={() => setSub("language")}
                type="button"
              >
                <IconCodeBlock /><span>{t(menu.fence ? "codeLanguage" : "insertCodeBlock")}</span>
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
                  <div className="ctx-lang-list" onMouseDown={event => event.preventDefault()}>
                    {languages.map((language) => (
                      <button key={language} onClick={() => pickLanguage(language)} type="button">
                        <IconCodeBlock />{language}
                        {menu.fence && normalizeInfo(menu.fence) === language ? " ✓" : ""}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          )}
          {prose && <>
            {flyout("insert", "insert", <>
              {item("insertMathBlock", () => withView(insertMathBlock), "Ctrl+Shift+M", <IconMath />)}
              <div className="ctx-sep" />
              {item("insertFootnote", () => withView(insertFootnote))}
              {item("insertLinkReference", () => withView(insertLinkReference))}
              {item("insertToc", () => withView(insertToc))}
              {item("insertYamlFrontMatter", () => withView(insertYamlFrontMatter))}
              <div className="ctx-sep" />
              {item("insertParagraphAbove", () => withView(insertParagraphAbove))}
              {item("insertParagraphBelow", () => withView(insertParagraphBelow))}
            </>)}
            {flyout("alert", "alertBox", <>
              {ALERT_KINDS.map(kind => item(ALERT_KEYS[kind], () => withView(current => insertAlert(current, kind))))}
            </>)}
          </>}
          {!locked && <>
            <div className="ctx-sep" />
            <div className="ctx-stack" onMouseEnter={() => setSub(null)}>
              {item("moveLineUp", () => run(() => editorBridge.current?.moveLineUp(), close), "Alt+↑")}
              {item("moveLineDown", () => run(() => editorBridge.current?.moveLineDown(), close), "Alt+↓")}
              {selected && item("delete", removeSelection, "Del", <IconDelete />)}
            </div>
          </>}
        </>}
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
