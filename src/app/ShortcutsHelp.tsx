import { GROUPS, useShortcut } from "./keybindings"
import { t } from "../shared/i18n"
import { useWorkspace } from "../features/workspace/store"
import { useDialogFocus } from "../shared/ui/useDialogFocus"

export function ShortcutsHelp() {
  const shortcut = useShortcut()
  const open = useWorkspace((state) => state.shortcutsOpen)
  const localeEpoch = useWorkspace((state) => state.localeEpoch)

  const close = () => useWorkspace.getState().setShortcutsOpen(false)
  const dialog = useDialogFocus<HTMLDivElement>(open, close)

  if (!open) return null
  void localeEpoch

  return (
    <div
      className="dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target !== event.currentTarget) return
        event.preventDefault()
        close()
      }}
    >
      <div className="dialog shortcuts-dialog" role="dialog" aria-modal="true" aria-label={t("keyboardShortcuts")} ref={dialog} tabIndex={-1}>
        <div className="shortcuts-header">
          <h2>{t("keyboardShortcuts")}</h2>
          <button
            className="ghost"
            onClick={close}
            type="button"
          >
            {t("close")}
          </button>
        </div>
        <div className="shortcuts-body">
          {GROUPS.map((group) => (
            <section className="shortcuts-group" key={group.title}>
              <h3>{t(group.title)}</h3>
              <ul>
                {group.rows.map((row) => (
                  <li key={row.label}>
                    <span>{t(row.label)}</span>
                    <kbd>{shortcut(row.shortcut,row.label) || "—"}</kbd>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </div>
  )
}
