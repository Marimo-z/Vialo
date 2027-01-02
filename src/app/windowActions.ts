import { api } from "../shared/api"
import { t } from "../shared/i18n"
import { useWorkspace } from "../features/workspace/store"

export const windowActions = [
  { label: "toggleFullscreen", shortcut: "F11" },
  { label: "openDevtools", shortcut: "Shift+F12" },
] as const

export async function runWindowAction(action: typeof windowActions[number]["label"]) {
  try {
    await api[action]()
    if (action === "toggleFullscreen") window.dispatchEvent(new Event("vialo:fullscreen"))
  } catch {
    useWorkspace.getState().setToast(t("commandFailed"))
  }
}
