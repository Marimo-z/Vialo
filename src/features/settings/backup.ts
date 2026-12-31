import { saveBindings, useBindings, validateBindings } from "../../app/keybindings"
import { storePreference } from "../../shared/portable"
import { defaults as exportDefaults, papers, formats, optionsFor } from "../export/formats"
import { pdfKey, pdfPreferences } from "../export/pdfPreferences"
import { useWorkspace } from "../workspace/store"
import { persistPreference } from "../workspace/session"
import { applyTheme, applyTypography, clampFontSize, normalizeLineHeight, normalizeEditorFont, normalizeMonoFont } from "./appearance"
import { changeGeneral, useGeneral, validatedGeneral } from "./general"

const fields = ["theme","contentWidth","editorFont","monoFont","fontSize","lineHeight","toolbarVisible",
  "autoPair","smartPaste","showBackToTop","inlineMath","blockMath","mermaidDiagrams","showImages","imageDotSlash",
  "preferRelativeImages","openExportFolder","spellcheck","autoCheckUpdates"] as const

export function backup(keysOnly: boolean) {
  const data = { version: 1, bindings: useBindings.getState().map }
  if (keysOnly) return data
  const state = useWorkspace.getState()
  const { tray, folder, startup, windowBounds, ...general } = useGeneral.getState()
  const options = Object.fromEntries(formats.map(id => {
    const { cover, reference, ...values } = optionsFor(id)
    return [id, values]
  }))
  return { ...data, general, options, pdf: pdfPreferences(),
    preferences: Object.fromEntries(fields.map(key => [key,state[key]])) }
}

function selectValues<T extends object>(base:T, input:Record<string,unknown>):T {
  if (!input || Array.isArray(input) || typeof input !== "object") throw Error("invalid")
  const result = { ...base }
  for (const key of Object.keys(base) as (keyof T & string)[]) {
    if (!Object.hasOwn(input,key)) continue
    const value = input[key]
    if (typeof value !== typeof base[key] || typeof value === "string" && value.length > 2048) throw Error(key)
    Object.assign(result, { [key]: value })
  }
  return result
}

export function prepareImport(text:string, keysOnly:boolean) {
  const data = JSON.parse(text)
  if (data?.version !== 1) throw Error("version")
  const bindings = validateBindings(data.bindings)
  if (keysOnly) return () => saveBindings(bindings)
  const state = useWorkspace.getState()
  const base = Object.fromEntries(fields.map(key => [key,state[key]])) as Pick<typeof state,typeof fields[number]>
  const prefs = selectValues(base,data.preferences)
  if (!["system","light","dark"].includes(prefs.theme) || !["narrow","normal","wide"].includes(prefs.contentWidth)) throw Error("theme")
  prefs.fontSize = clampFontSize(prefs.fontSize)
  prefs.lineHeight = normalizeLineHeight(prefs.lineHeight)
  prefs.editorFont = normalizeEditorFont(prefs.editorFont)
  prefs.monoFont = normalizeMonoFont(prefs.monoFont)
  const { tray, folder, startup, windowBounds } = useGeneral.getState()
  const general = validatedGeneral({ ...selectValues(useGeneral.getState(),data.general), tray, folder, startup, windowBounds })
  const pdf = selectValues(pdfPreferences(),data.pdf)
  const options = Object.fromEntries(formats.map(id => {
    const {cover,reference} = optionsFor(id)
    const values = selectValues(exportDefaults,data.options[id])
    if (!["inherit","folder","file","none"].includes(values.after) || !/^#[0-9a-f]{6}$/i.test(values.background)) throw Error(id)
    if (!Object.hasOwn(papers,values.paper) || !["system","light","dark"].includes(values.theme)
      || ![960,1440,1920,2560].includes(values.width) || !Number.isInteger(values.level)
      || values.level < 1 || values.level > 6 || !Number.isInteger(values.columns)
      || values.columns < 20 || values.columns > 240) throw Error(id)
    return [id,{ ...values,cover,reference }]
  }))
  return () => {
    storePreference(pdfKey,JSON.stringify(pdf))
    storePreference("vialo.export.v1",JSON.stringify(options))
    changeGeneral(general)
    saveBindings(bindings)
    useWorkspace.setState(prefs)
    applyTheme(prefs.theme)
    applyTypography()
    persistPreference()
  }
}
