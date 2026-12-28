import { compareDraft } from "../../features/ai/diff"
import { t } from "../i18n"
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react"
import { useWorkspace } from "../../features/workspace/store"
import { useDialogFocus } from "./useDialogFocus"

function ConflictDiff({ mine, disk }: { mine: string; disk: string }) {
  const [expanded, setExpanded] = useState(false)
  return <details className="conflict-diff" onToggle={event => setExpanded(event.currentTarget.open)}>
    <summary>{t("historyCompare")} · {t("diskVersion")}</summary>
    {expanded && <>
      <small><del>{t("historyCurrentOnly")}</del> · <ins>{t("diskVersion")}</ins></small>
      <pre>{compareDraft(mine, disk).map(({ before, after }, i) =>
        before === after ? before : <span key={i}><del>{before}</del><ins>{after}</ins></span>)}</pre>
    </>}
  </details>
}

export function Prompt() {
  const dialog = useWorkspace((state) => state.dialog)
  const titleId = useId()
  const bodyId = useId()
  const input = useRef<HTMLInputElement>(null)
  const cancel = dialog?.actions.find(action => action.id === (dialog.dismissAction ?? "cancel"))
  const primary = dialog?.actions.find(action => action.tone === "primary")

  function finish(action: string) {
    if (!dialog || useWorkspace.getState().dialog !== dialog) return
    const value = input.current?.value ?? dialog.value ?? ""
    useWorkspace.getState().setDialog(null)
    dialog.resolve({ action, value })
  }

  const form = useDialogFocus<HTMLFormElement>(dialog, () => { if (cancel) finish(cancel.id) })
  useLayoutEffect(() => {
    if (input.current && dialog?.value !== undefined) {
      input.current.value = dialog.value
      input.current.setSelectionRange(0, dialog.selectionEnd ?? dialog.value.length)
    }
  }, [dialog])
  if (!dialog) return null

  return (
    <div className="dialog-backdrop">
      <form
        aria-describedby={dialog.body ? bodyId : undefined}
        aria-labelledby={titleId}
        aria-modal="true"
        className="dialog"
        data-dialog-initial={dialog.value === undefined && !cancel ? true : undefined}
        ref={form}
        role="dialog"
        tabIndex={-1}
        onSubmit={(event) => {
          event.preventDefault()
          if (dialog.value !== undefined && primary) finish(primary.id)
        }}
      >
        <h2 id={titleId}>{dialog.title}</h2>
        {dialog.body ? <p id={bodyId}>{dialog.body}</p> : null}
        {dialog.comparison && <ConflictDiff {...dialog.comparison} />}
        {dialog.value !== undefined ? (
          <input aria-labelledby={titleId} data-dialog-initial defaultValue={dialog.value} placeholder={dialog.placeholder} ref={input} />
        ) : null}
        <div className="dialog-actions">
          {dialog.actions.map((action) => {
            const submit = dialog.value !== undefined && action === primary
            return (
              <button
                className={action.tone ?? "ghost"}
                data-dialog-initial={dialog.value === undefined && action === cancel ? true : undefined}
                key={action.id}
                onClick={submit ? undefined : () => finish(action.id)}
                type={submit ? "submit" : "button"}
              >
                {action.label}
              </button>
            )
          })}
        </div>
      </form>
    </div>
  )
}

export function Toast() {
  const toast = useWorkspace((state) => state.toast)

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => {
      if (useWorkspace.getState().toast === toast) useWorkspace.getState().setToast(null)
    }, 2800)
    return () => window.clearTimeout(timer)
  }, [toast])

  if (!toast) return null
  return <div className="toast">{toast}</div>
}
