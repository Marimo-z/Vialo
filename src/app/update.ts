import { api } from "../shared/api"
import { t } from "../shared/i18n"
import { portable } from "../shared/portable"
import { LINKS } from "../features/workspace/links"
import { askDialog, useWorkspace } from "../features/workspace/store"

function toast(message: string, ms = 3600) {
  useWorkspace.getState().setToast(message)
  window.setTimeout(() => {
    if (useWorkspace.getState().toast === message) useWorkspace.getState().setToast(null)
  }, ms)
}

let checking = false

async function upgrade(tag: string) {
  const { setToast } = useWorkspace.getState()
  let message = t("updateDownloading")
  setToast(message)
  let downloading = true
  try {
    await api.downloadUpdate(tag, percent => {
      if (!downloading) return
      message = t("updateDownloading") + " " + percent + "%"
      setToast(message)
    })
  } finally {
    downloading = false
    if (useWorkspace.getState().toast === message) setToast(null)
  }
  try {
    const choice = await askDialog({
      title: t("updateAvailableTitle"),
      body: t("updateReady").replace("{version}", tag.replace(/^v/, "")),
      dismissAction: "later",
      actions: [
        { id: "later", label: t("updateLater") },
        { id: "install", label: t("updateInstall"), tone: "primary" },
      ],
    })
    if (choice.action === "install") {
      const { installPreparedUpdate } = await import("../features/workspace/workspace")
      await installPreparedUpdate()
    }
  } finally {
    // On Windows successful installation exits the process. Release cancelled downloads.
    await api.finishUpdate(false)
  }
}

/** Check GitHub Releases for a newer version. `silent` skips "up to date" toasts. */
export async function checkForUpdates(options: { silent?: boolean } = {}): Promise<void> {
  if (checking) return
  checking = true
  const silent = options.silent === true
  if (!silent) toast(t("updateChecking"), 1800)
  try {
    const remote = await api.availableUpdate()
    if (!remote) {
      if (!silent) toast(t("updateLatest"))
      return
    }
    const arch = import.meta.env.TAURI_ENV_ARCH
    const direct = !portable && (!arch || arch === "x86_64")
      && typeof navigator !== "undefined" && navigator.platform.startsWith("Win")
    const github = { id: "open", label: t("updateOpenDownload") }
    const later = { id: "later", label: t("updateLater") }
    const choice = await askDialog({
      title: t("updateAvailableTitle"),
      body: t("updateAvailableBody").replace("{version}", remote.replace(/^v/i, "")),
      dismissAction: "later",
      actions: direct
        ? [later, github, { id: "upgrade", label: t("updateDirect"), tone: "primary" }]
        : [later, { ...github, tone: "primary" }],
    })
    const url = `${LINKS.changelog}/tag/${remote}`
    if (choice.action === "open") await api.openExternal(url)
    if (direct && choice.action === "upgrade") {
      try {
        await upgrade(remote)
      } catch {
        const fallback = await askDialog({
          title: t("updateAvailableTitle"), body: t("updateFailed"), dismissAction: "later",
          actions: [later, { ...github, tone: "primary" }],
        })
        if (fallback.action === "open") await api.openExternal(url)
      }
    }
  } catch {
    if (!silent) toast(t("updateCheckFailed"))
  } finally {
    checking = false
  }
}
