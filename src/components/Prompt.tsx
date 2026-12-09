import { useEffect, useRef } from "react"
import { useWorkspace } from "../store"

export function Prompt() {
  const dialog = useWorkspace((state) => state.dialog)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (dialog?.value !== undefined) input.current?.focus()
  }, [dialog])
  if (!dialog) return null

  function finish(action: string) {
    const value = input.current?.value ?? dialog?.value ?? ""
    dialog?.resolve({ action, value })
    useWorkspace.getState().setDialog(null)
  }

  return (
    <div className="dialog-backdrop">
      <form
        className="dialog"
        onSubmit={(event) => {
          event.preventDefault()
          const primary = dialog.actions.find((action) => action.tone === "primary") ?? dialog.actions[dialog.actions.length - 1]
          finish(primary.id)
        }}
      >
        <h2>{dialog.title}</h2>
        {dialog.body ? <p>{dialog.body}</p> : null}
        {dialog.value !== undefined ? (
          <input defaultValue={dialog.value} onKeyDown={(event) => { if (event.key === "Escape") finish("cancel") }} placeholder={dialog.placeholder} ref={input} />
        ) : null}
        <div className="dialog-actions">
          {dialog.actions.map((action) => (
            <button className={action.tone ?? "ghost"} key={action.id} onClick={() => finish(action.id)} type={action.tone === "primary" ? "submit" : "button"}>
              {action.label}
            </button>
          ))}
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
