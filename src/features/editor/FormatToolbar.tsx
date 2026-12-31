import { useShortcut } from "../../app/keybindings"
import { moveMenuFocus } from "../../shared/lib/menuKeys"
import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react"
import { documents } from "../../shared/docs"
import { ALERT_KINDS, type AlertKind } from "./alerts"
import { editorBridge } from "./bridge"
import { redoDepth, undoDepth } from "@codemirror/commands"
import { redoShortcut, undoShortcut } from "./historyShortcuts"
import { activeMarks, type ListKind } from "./format"
import { t, type Key } from "../../shared/i18n"
import { useWorkspace } from "../workspace/store"
import { TipButton } from "../../shared/ui/Tip"
import {
  IconAlert,
  IconAlertCaution,
  IconAlertImportant,
  IconAlertNote,
  IconAlertTip,
  IconAlertWarning,
  IconBold,
  IconBullet,
  IconCodeBlock,
  IconHeading,
  IconImage,
  IconInlineCode,
  IconItalic,
  IconLink,
  IconList,
  IconMath,
  IconOrdered,
  IconParagraph,
  IconQuote,
  IconRule,
  IconStrike,
  IconTable,
  IconTask,
  IconUndo,
  IconRedo,
} from "./toolbarIcons"

type MenuAction = {
  id: string
  label: string
  shortcut?: string
  checked?: boolean
  run?: () => void
}

type MenuItem = { id: string; sep: true } | MenuAction

const ALERT_KEYS: Record<AlertKind, Key> = {
  NOTE: "alertNote",
  TIP: "alertTip",
  IMPORTANT: "alertImportant",
  WARNING: "alertWarning",
  CAUTION: "alertCaution",
}

function headingLabel(level: number) {
  return t(`heading${level}` as Key)
}

function styleTriggerIcon(heading: number) {
  return heading > 0 ? <IconHeading level={heading} /> : <IconParagraph />
}

function listTriggerIcon(list: ListKind | null) {
  if (list === "ordered") return <IconOrdered />
  if (list === "task") return <IconTask />
  if (list === "bullet") return <IconBullet />
  return <IconList />
}

function alertTriggerIcon(kind: string | null) {
  switch (kind) {
    case "NOTE":
      return <IconAlertNote />
    case "TIP":
      return <IconAlertTip />
    case "IMPORTANT":
      return <IconAlertImportant />
    case "WARNING":
      return <IconAlertWarning />
    case "CAUTION":
      return <IconAlertCaution />
    default:
      return <IconAlert />
  }
}

function listTip(list: ListKind | null) {
  if (list === "ordered") return t("orderedList")
  if (list === "task") return t("taskList")
  if (list === "bullet") return t("bulletList")
  return t("listMenu")
}

function alertTip(kind: string | null) {
  if (kind === "NOTE") return t("alertNote")
  if (kind === "TIP") return t("alertTip")
  if (kind === "IMPORTANT") return t("alertImportant")
  if (kind === "WARNING") return t("alertWarning")
  if (kind === "CAUTION") return t("alertCaution")
  return t("alertBox")
}

function styleTip(heading: number) {
  return heading > 0 ? headingLabel(heading) : t("paragraphMenu")
}

function ToolbarMenu({
  label,
  tip,
  disabled,
  active,
  items,
}: {
  label: ReactNode
  tip: string
  disabled?: boolean
  active?: boolean
  items: MenuItem[]
}) {
  const shortcutText = useShortcut()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const menuId = useId()

  useEffect(() => {
    if (disabled) setOpen(false)
  }, [disabled])

  useEffect(() => {
    if (!open) return
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.isComposing || event.defaultPrevented) return
      if (event.key === "Escape" || event.key === "Tab") {
        if (event.key === "Escape") event.preventDefault()
        root.current?.querySelector<HTMLButtonElement>(".toolbar-menu-trigger")?.focus()
        setOpen(false)
      } else moveMenuFocus(event, root.current?.querySelector(".toolbar-dropdown"))
    }
    const onBlur = () => setOpen(false)
    window.addEventListener("blur", onBlur)
    window.addEventListener("pointerdown", onPointer)
    window.addEventListener("keydown", onKey)
    return () => {
      window.removeEventListener("blur", onBlur)
      window.removeEventListener("pointerdown", onPointer)
      window.removeEventListener("keydown", onKey)
    }
  }, [open])

  return (
    <div className={open ? "toolbar-menu is-open" : "toolbar-menu"} ref={root}>
      <TipButton
        aria-expanded={open}
        aria-haspopup="menu"
        aria-controls={menuId}
        className={active || open ? "is-on toolbar-menu-trigger" : "toolbar-menu-trigger"}
        disabled={disabled}
        onClick={() => {
          if (disabled) return
          setOpen((value) => !value)
        }}
        placement="bottom"
        tip={tip}
        tipEnabled={!open}
      >
        {label}
        <span className="toolbar-caret" aria-hidden="true">
          ▾
        </span>
      </TipButton>
      {open && !disabled ? (
        <div className="toolbar-dropdown" id={menuId} role="menu">
          {items.map((item) => {
            if ("sep" in item) return <div className="toolbar-dropdown-sep" key={item.id} />
            const action = item
            return (
              <div className="toolbar-dropdown-item" key={action.id}>
                <button
                  className={action.checked ? "is-checked" : undefined}
                  disabled={disabled}
                  onClick={() => {
                    if (disabled) return
                    action.run?.()
                    setOpen(false)
                  }}
                  role="menuitem"
                  type="button"
                >
                  <span>
                    {action.checked ? "✓ " : ""}
                    {action.label}
                  </span>
                  {action.shortcut && shortcutText(action.shortcut) ? <kbd>{shortcutText(action.shortcut)}</kbd> : null}
                </button>
              </div>
            )
          })}
        </div>
      ) : null}
    </div>
  )
}

export function FormatToolbar({ plain = false }: { plain?: boolean } = {}) {
  const visible = useWorkspace((state) => state.toolbarVisible)
  const readOnlyMode = useWorkspace((state) => state.readOnlyMode)
  const activeId = useWorkspace((state) => state.activeId)
  const cursorHead = useSyncExternalStore(
    (listener) => documents.subscribe(listener),
    () => documents.get(activeId)?.cursorHead ?? 0,
    () => 0,
  )
  const text = useSyncExternalStore(
    (listener) => documents.subscribe(listener),
    () => documents.get(activeId)?.text ?? "",
    () => "",
  )

  const canUndo = useSyncExternalStore(editorBridge.subscribe, () => {
    const state = editorBridge.current?.view?.state
    return !!state && !state.readOnly && undoDepth(state) > 0
  })
  const canRedo = useSyncExternalStore(editorBridge.subscribe, () => {
    const state = editorBridge.current?.view?.state
    return !!state && !state.readOnly && redoDepth(state) > 0
  })

  if (!visible) return null

  const view = editorBridge.current?.view
  const marks = view && !plain
    ? activeMarks(view)
    : { bold: false, italic: false, strike: false, code: false, heading: 0, list: null, alert: null }
  void cursorHead
  void text

  const locked = readOnlyMode
  const run = (action: () => void) => () => {
    if (locked) return
    action()
    editorBridge.current?.view?.focus()
  }

  const styleItems: MenuItem[] = [
    ...([1, 2, 3, 4, 5, 6] as const).map((level) => ({
      id: `h${level}`,
      label: headingLabel(level),
      shortcut: `Ctrl+${level}`,
      checked: marks.heading === level,
      run: run(() => editorBridge.current?.heading(level)),
    })),
    {
      id: "paragraph",
      label: t("paragraph"),
      shortcut: "Ctrl+0",
      checked: marks.heading === 0,
      run: run(() => editorBridge.current?.clearHeading()),
    },
  ]

  const listItems: MenuItem[] = [
    {
      id: "bullet",
      label: t("bulletList"), shortcut: "Ctrl+Shift+8",
      checked: marks.list === "bullet",
      run: run(() => editorBridge.current?.bullet()),
    },
    {
      id: "ordered",
      label: t("orderedList"), shortcut: "Ctrl+Shift+7",
      checked: marks.list === "ordered",
      run: run(() => editorBridge.current?.ordered()),
    },
    {
      id: "task",
      label: t("taskList"), shortcut: "Ctrl+Shift+9",
      checked: marks.list === "task",
      run: run(() => editorBridge.current?.task()),
    },
  ]

  const alertItems: MenuItem[] = ALERT_KINDS.map((kind) => ({
    id: kind,
    label: t(ALERT_KEYS[kind]),
    checked: marks.alert === kind,
    run: run(() => editorBridge.current?.alert(kind)),
  }))

  return (
    <div className={locked ? "format-toolbar is-readonly" : "format-toolbar"} aria-disabled={locked || undefined}>
      <TipButton
        aria-label={t("undo")}
        disabled={locked || !canUndo}
        onClick={run(() => editorBridge.current?.undo())}
        placement="bottom"
        tip={`${t("undo")} · ${undoShortcut}`}
      >
        <IconUndo />
      </TipButton>
      <TipButton
        aria-label={t("redo")}
        disabled={locked || !canRedo}
        onClick={run(() => editorBridge.current?.redo())}
        placement="bottom"
        tip={`${t("redo")} · ${redoShortcut}`}
      >
        <IconRedo />
      </TipButton>
      {plain ? <>
        <span className="toolbar-sep" />
        <TipButton tip={t("find")} onClick={() => useWorkspace.getState().setFind(true, false)}>{t("find")}</TipButton>
        <TipButton tip={t("replace")} onClick={() => useWorkspace.getState().setFind(true, true)}>{t("replace")}</TipButton>
      </> : <>
      <span className="toolbar-sep" />
      <ToolbarMenu
        active
        disabled={locked}
        items={styleItems}
        label={styleTriggerIcon(marks.heading)}
        tip={styleTip(marks.heading)}
      />
      <span className="toolbar-sep" />
      <TipButton
        className={marks.bold ? "is-on" : undefined}
        disabled={locked}
        onClick={run(() => editorBridge.current?.bold())}
        placement="bottom"
        tip={t("bold")}
      >
        <IconBold />
      </TipButton>
      <TipButton
        className={marks.italic ? "is-on" : undefined}
        disabled={locked}
        onClick={run(() => editorBridge.current?.italic())}
        placement="bottom"
        tip={t("italic")}
      >
        <IconItalic />
      </TipButton>
      <TipButton
        className={marks.strike ? "is-on" : undefined}
        disabled={locked}
        onClick={run(() => editorBridge.current?.strike())}
        placement="bottom"
        tip={t("strike")}
      >
        <IconStrike />
      </TipButton>
      <TipButton
        className={marks.code ? "is-on" : undefined}
        disabled={locked}
        onClick={run(() => editorBridge.current?.code())}
        placement="bottom"
        tip={t("inlineCode")}
      >
        <IconInlineCode />
      </TipButton>
      <TipButton
        disabled={locked}
        onClick={run(() => editorBridge.current?.link())}
        placement="bottom"
        tip={t("insertLink")}
      >
        <IconLink />
      </TipButton>
      <span className="toolbar-sep" />
      <ToolbarMenu
        active={!!marks.list}
        disabled={locked}
        items={listItems}
        label={listTriggerIcon(marks.list)}
        tip={listTip(marks.list)}
      />
      <TipButton
        disabled={locked}
        onClick={run(() => editorBridge.current?.quote())}
        placement="bottom"
        tip={t("quote")}
      >
        <IconQuote />
      </TipButton>
      <ToolbarMenu
        active={!!marks.alert}
        disabled={locked}
        items={alertItems}
        label={alertTriggerIcon(marks.alert)}
        tip={alertTip(marks.alert)}
      />
      <span className="toolbar-sep" />
      <TipButton
        disabled={locked}
        onClick={run(() => editorBridge.current?.insertTable())}
        placement="bottom"
        tip={t("insertTable")}
      >
        <IconTable />
      </TipButton>
      <TipButton
        disabled={locked}
        onClick={run(() => editorBridge.current?.insertCodeBlock())}
        placement="bottom"
        tip={t("insertCodeBlock")}
      >
        <IconCodeBlock />
      </TipButton>
      <TipButton
        disabled={locked}
        onClick={run(() => editorBridge.current?.insertMathBlock())}
        placement="bottom"
        tip={t("insertMathBlock")}
      >
        <IconMath />
      </TipButton>
      <TipButton
        disabled={locked}
        onClick={run(() => editorBridge.current?.pickImage())}
        placement="bottom"
        tip={t("insertImage")}
      >
        <IconImage />
      </TipButton>
      <TipButton
        disabled={locked}
        onClick={run(() => editorBridge.current?.rule())}
        placement="bottom"
        tip={t("horizontalRule")}
      >
        <IconRule />
      </TipButton>
      </>}
    </div>
  )
}
