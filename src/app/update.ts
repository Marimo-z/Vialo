import { api } from "../shared/api"
import { t } from "../shared/i18n"
import { LINKS } from "../features/workspace/links"
import { askDialog, useWorkspace } from "../features/workspace/store"

function toast(message: string, ms = 3600) {
  useWorkspace.getState().setToast(message)
  window.setTimeout(() => {
    if (useWorkspace.getState().toast === message) useWorkspace.getState().setToast(null)
  }, ms)
}

/** Check GitHub Releases for a newer version. `silent` skips "up to date" toasts. */
export async function checkForUpdates(options: { silent?: boolean } = {}): Promise<void> {
  const silent = options.silent === true
  if (!silent) toast(t("updateChecking"), 1800)
  try {
    const remote = await api.availableUpdate()
    if (!remote) {
      if (!silent) toast(t("updateLatest"))
      return
    }
    const choice = await askDialog({
      title: t("updateAvailableTitle"),
      body: t("updateAvailableBody").replace("{version}", remote.replace(/^v/i, "")),
      dismissAction: "later",
      actions: [
        { id: "later", label: t("updateLater") },
        { id: "open", label: t("updateOpenDownload"), tone: "primary" },
      ],
    })
    if (choice.action === "open") await api.openExternal(`${LINKS.changelog}/tag/${remote}`)
  } catch {
    if (!silent) toast(t("updateCheckFailed"))
  }
}
