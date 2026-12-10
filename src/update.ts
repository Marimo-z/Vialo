import { getVersion } from "@tauri-apps/api/app"
import { openUrl } from "@tauri-apps/plugin-opener"
import { t } from "./i18n"
import { askDialog, useWorkspace } from "./store"

const RELEASES_API = "https://api.github.com/repos/Marimo-z/Vialo/releases/latest"
const RELEASES_PAGE = "https://github.com/Marimo-z/Vialo/releases/latest"

type ReleaseInfo = {
  tag_name?: string
  html_url?: string
  name?: string
}

function normalizeVersion(raw: string): number[] {
  return raw
    .trim()
    .replace(/^v/i, "")
    .split(/[.+-]/)
    .filter(Boolean)
    .map((part) => {
      const match = part.match(/^\d+/)
      return match ? Number(match[0]) : 0
    })
}

/** Return true when `remote` is newer than `current`. */
export function isRemoteNewer(current: string, remote: string): boolean {
  const left = normalizeVersion(current)
  const right = normalizeVersion(remote)
  const length = Math.max(left.length, right.length)
  for (let index = 0; index < length; index += 1) {
    const a = left[index] ?? 0
    const b = right[index] ?? 0
    if (b > a) return true
    if (b < a) return false
  }
  return false
}

function toast(message: string, ms = 3600) {
  useWorkspace.getState().setToast(message)
  window.setTimeout(() => {
    if (useWorkspace.getState().toast === message) useWorkspace.getState().setToast(null)
  }, ms)
}

async function fetchLatestRelease(): Promise<ReleaseInfo> {
  const response = await fetch(RELEASES_API, {
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": "Vialo",
    },
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return (await response.json()) as ReleaseInfo
}

/** Check GitHub Releases for a newer version. `silent` skips "up to date" toasts. */
export async function checkForUpdates(options: { silent?: boolean } = {}): Promise<void> {
  const silent = options.silent === true
  if (!silent) toast(t("updateChecking"), 1800)
  try {
    const [current, release] = await Promise.all([getVersion(), fetchLatestRelease()])
    const remote = (release.tag_name || release.name || "").trim()
    if (!remote) {
      if (!silent) toast(t("updateCheckFailed"))
      return
    }
    if (!isRemoteNewer(current, remote)) {
      if (!silent) toast(t("updateLatest"))
      return
    }
    const url = release.html_url || RELEASES_PAGE
    const choice = await askDialog({
      title: t("updateAvailableTitle"),
      body: t("updateAvailableBody").replace("{version}", remote.replace(/^v/i, "")),
      dismissAction: "later",
      actions: [
        { id: "later", label: t("updateLater") },
        { id: "open", label: t("updateOpenDownload"), tone: "primary" },
      ],
    })
    if (choice.action === "open") await openUrl(url)
  } catch {
    if (!silent) toast(t("updateCheckFailed"))
  }
}
