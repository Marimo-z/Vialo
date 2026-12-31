import { invoke } from "@tauri-apps/api/core"

export const portable = typeof window !== "undefined" && "__VIALO_PORTABLE__" in window

// Only persist editor preferences. Never copy a browser profile, cookies or AI secrets.
const keys = ["vialo.bindings.v1", "vialo.general.v1", "vialo.zoom", "vialo.follow", "vialo.export.v1", "vialo.pdf.v1", "vialo.previewScrollSync",
  "vialo.translation.language", "vialo.spelling.language", "vialo.spelling.personal"]

let timer = 0
let saved = ""
let pending = Promise.resolve()

function snapshot() {
  const values: Record<string, string> = {}
  for (const key of keys) {
    const value = localStorage.getItem(key)
    if (value !== null) values[key] = value
  }
  return values
}

export async function restorePortablePreferences() {
  if (!portable) return
  const values = await invoke<Record<string, string>>("portable_preferences")
  for (const key of keys) {
    if (typeof values[key] === "string") localStorage.setItem(key, values[key])
  }
  saved = JSON.stringify(snapshot())
}

export function storePreference(key: string, value: string | null) {
  if (value === null) localStorage.removeItem(key)
  else localStorage.setItem(key, value)
  if (!portable) return
  window.clearTimeout(timer)
  timer = window.setTimeout(() => {
    // A failed write remains dirty and will be retried on the next flush.
    void flushPortablePreferences().catch(() => {})
  }, 800)
}

export function flushPortablePreferences() {
  if (!portable) return Promise.resolve()
  window.clearTimeout(timer)
  pending = pending.catch(() => {}).then(async () => {
    const update = snapshot()
    const json = JSON.stringify(update)
    if (json === saved) return
    await invoke("portable_preferences", { update })
    saved = json
  })
  return pending
}
