import { create } from "zustand"
import { storePreference } from "../../shared/portable"

export const defaults = {
  restorePanes:true, startup: "resume", folder: "", lastNew: false, rememberCursor: true, windowBounds: false,
  wheelZoom: false, speed: 100, saveFeedback: true, exportFeedback: true, reduceMotion: false, tray: false,
}
type General = typeof defaults
export const generalKey = "vialo.general.v1"
export function validatedGeneral(data: Partial<General>) {
  const result = { ...defaults }
  for (const key of Object.keys(defaults) as (keyof General)[]) {
    if (data[key] === undefined) continue
    if (typeof data[key] !== typeof defaults[key]) throw Error(key)
    Object.assign(result,{ [key]: data[key] })
  }
  if (!["resume","blank","folder"].includes(result.startup) || ![50,75,100,125,150,200].includes(result.speed)) throw Error("general")
  return result
}
function read() {
  try { return validatedGeneral(JSON.parse(localStorage.getItem(generalKey) || "{}")) } catch { return defaults }
}
export const useGeneral = create<General>(() => read())
export function changeGeneral(patch: Partial<General>) {
  const next = validatedGeneral({ ...useGeneral.getState(), ...patch })
  storePreference(generalKey, JSON.stringify(next))
  useGeneral.setState(next)
}

