import { storePreference } from "../shared/portable"
import { getCurrentWebview } from "@tauri-apps/api/webview"
import { create } from "zustand"
import { t } from "../shared/i18n"
import { useWorkspace } from "../features/workspace/store"

const storageKey = "vialo.zoom"
export const minZoom = 80
export const maxZoom = 150
const zoomStep = 10
export const zoomOptions = Array.from({ length: (maxZoom - minZoom) / zoomStep + 1 }, (_, index) => {
  const id = minZoom + index * zoomStep
  return { id, label: `${id}%` }
})
export const useZoom = create(() => ({ percent: 100 }))
let applied = 100
let updating = false

export function changeZoom(step: -1 | 0 | 1) {
  return setZoom(step ? useZoom.getState().percent + step * zoomStep : 100)
}

export function setZoom(next: number) {
  useZoom.setState({ percent: Math.max(minZoom, Math.min(maxZoom, next)) })
  return syncZoom()
}

export function restoreZoom() {
  try {
    const percent = Number(localStorage.getItem(storageKey))
    if (percent >= minZoom && percent <= maxZoom && percent % zoomStep === 0) {
      useZoom.setState({ percent })
      void syncZoom()
    }
  } catch { /* Storage can be unavailable. */ }
}

// Serialize native updates so fast key repeats cannot finish out of order.
async function syncZoom() {
  if (updating) return
  updating = true
  try {
    while (applied !== useZoom.getState().percent) {
      const target = useZoom.getState().percent
      await getCurrentWebview().setZoom(target / 100)
      applied = target
      try { storePreference(storageKey, String(target)) } catch { /* Session only. */ }
    }
  } catch {
    useZoom.setState({ percent: applied })
    const message = t("zoomFailed")
    useWorkspace.getState().setToast(message)
    window.setTimeout(() => {
      if (useWorkspace.getState().toast === message) useWorkspace.getState().setToast(null)
    }, 3000)
  } finally {
    updating = false
  }
}
