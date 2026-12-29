import { api, type ContentWidth, type ThemeChoice } from "../../shared/api"
import { customFamily, loadImportedFont } from "./fonts"
import { htmlLang } from "../../shared/i18n"
import { useWorkspace } from "../workspace/store"

const WIDTH_MAP: Record<ContentWidth, string> = {
  narrow: "600px",
  normal: "720px",
  wide: "880px",
}

export const EDITOR_FONTS: Record<string, string> = {
  default: "var(--font-ui)",
  serif: 'Georgia, "Times New Roman", "Songti SC", serif',
  sans: '"Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif',
  songti: '"Songti SC", SimSun, "Noto Serif CJK SC", serif',
}

export const MONO_FONTS: Record<string, string> = {
  default: '"Cascadia Code", "Sarasa Mono SC", Consolas, ui-monospace, monospace',
  cascadiacode: '"Cascadia Code", Consolas, monospace',
  consolas: 'Consolas, "Courier New", monospace',
  jetbrains: '"JetBrains Mono", Consolas, monospace',
}

export const EDITOR_FONT_PRESETS = ["default", "serif", "sans", "songti"] as const
export const MONO_FONT_PRESETS = ["default", "cascadiacode", "consolas", "jetbrains"] as const
export const LINE_HEIGHT_PRESETS = [1.5, 1.6, 1.65, 1.75, 1.9] as const
export const FONT_SIZE_STEPS = [14, 16, 17, 18, 19, 21, 24, 28, 32] as const
export const AUTO_SAVE_DELAYS = [300, 900, 2000] as const

export function clampFontSize(size: number) {
  if (!Number.isFinite(size)) return 17
  return Math.min(32, Math.max(14, Math.round(size)))
}

export function stepFontSize(current: number, direction: -1 | 1) {
  const size = clampFontSize(current)
  if (direction < 0) {
    for (let index = FONT_SIZE_STEPS.length - 1; index >= 0; index -= 1) {
      if (FONT_SIZE_STEPS[index] < size) return FONT_SIZE_STEPS[index]
    }
    return FONT_SIZE_STEPS[0]
  }
  for (const step of FONT_SIZE_STEPS) {
    if (step > size) return step
  }
  return FONT_SIZE_STEPS[FONT_SIZE_STEPS.length - 1]
}

export function normalizeDelay(ms: number) {
  if (!Number.isFinite(ms)) return 900
  let best: (typeof AUTO_SAVE_DELAYS)[number] = 900
  let score = Infinity
  for (const choice of AUTO_SAVE_DELAYS) {
    const delta = Math.abs(choice - ms)
    if (delta < score) {
      score = delta
      best = choice
    }
  }
  return best
}

export function normalizeEditorFont(font: string | undefined) {
  if (font && /^(system|file):\S[^\x00-\x1f\x7f]*$/.test(font)) return font
  return EDITOR_FONT_PRESETS.includes(font as (typeof EDITOR_FONT_PRESETS)[number]) ? font! : "default"
}

export function normalizeMonoFont(font: string | undefined) {
  return MONO_FONT_PRESETS.includes(font as (typeof MONO_FONT_PRESETS)[number]) ? font! : "default"
}

export function normalizeLineHeight(value: number) {
  if (!Number.isFinite(value)) return 1.65
  const clamped = Math.min(2.4, Math.max(1.4, value))
  let best: number = 1.65
  let score = Infinity
  for (const choice of LINE_HEIGHT_PRESETS) {
    const delta = Math.abs(choice - clamped)
    if (delta < score) {
      score = delta
      best = choice
    }
  }
  return score <= 0.05 ? best : Math.round(clamped * 100) / 100
}

let pendingPalette: { mode: string; palette: string } | undefined
let fallbackTimer = 0

function changeAppearance(update: () => void) {
  if (!useWorkspace.getState().ready || document.hidden || document.getElementById("launch-screen") ||
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
    update()
    return
  }
  if (typeof document.startViewTransition === "function") {
    const transition = document.startViewTransition(update)
    // A second switch can skip the previous animation before its first frame.
    void transition.ready.catch(() => {})
    return transition.updateCallbackDone
  }
  const root = document.documentElement
  root.classList.add("theme-fade")
  window.clearTimeout(fallbackTimer)
  fallbackTimer = window.setTimeout(() => root.classList.remove("theme-fade"), 220)
  update()
}

/** Apply light/dark from an explicit choice or the OS preference. */
export function applyTheme(theme: ThemeChoice) {
  const dark =
    theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches)
  const mode = dark ? "dark" : "light"
  const { palettes } = useWorkspace.getState()
  const palette = palettes[mode]
  const root = document.documentElement
  if (pendingPalette?.mode !== mode || pendingPalette.palette !== palette) {
    pendingPalette = undefined
    if (root.dataset.theme !== mode || root.dataset.palette !== palette) {
      const request = pendingPalette = { mode, palette }
      void changeAppearance(() => {
        if (pendingPalette !== request) return
        pendingPalette = undefined
        root.dataset.theme = mode
        root.dataset.palette = palette
      })
    }
  }
  rememberBootHint("light", palettes.light)
  rememberBootHint("dark", palettes.dark)
  rememberBootHint("theme", theme)
  applyDocumentLang()
}

function rememberBootHint(key: "theme" | "locale" | "light" | "dark", value: string) {
  try { localStorage.setItem(`vialo.boot.${key}`, value) } catch { /* Native settings still apply. */ }
}

export function applyDocumentLang() {
  document.documentElement.lang = htmlLang()
  rememberBootHint("locale", useWorkspace.getState().locale)
}

export function applyTypography(
  fontSize = useWorkspace.getState().fontSize,
  contentWidth = useWorkspace.getState().contentWidth,
) {
  const state = useWorkspace.getState()
  const root = document.documentElement.style
  root.setProperty("--editor-font-size", `${fontSize}px`)
  root.setProperty("--content-width", WIDTH_MAP[contentWidth] ?? WIDTH_MAP.normal)
  root.setProperty("--content-pad-x", contentWidth === "wide" ? "48px" : contentWidth === "narrow" ? "36px" : "40px")
  root.setProperty("--content-pad-y", fontSize >= 21 ? "40px" : "32px")
  const key = normalizeEditorFont(state.editorFont)
  root.setProperty("--font-editor", EDITOR_FONTS[key] ?? customFamily(key))
  if (key.startsWith("file:")) {
    void loadImportedFont(key).then(family => {
      if (useWorkspace.getState().editorFont === key) root.setProperty("--font-editor", family)
    }).catch(() => { /* Keep the default if the local copy is unavailable. */ })
  }
  root.setProperty("--font-mono", MONO_FONTS[state.monoFont] ?? MONO_FONTS.default)
  const lineHeight = Number.isFinite(state.lineHeight) ? state.lineHeight : 1.65
  root.setProperty("--editor-line-height", String(lineHeight))
}

let themeRequest = 0

/** A delayed read must never undo a newer reload or re-enable a disabled theme. */
export async function applyCustomTheme(enabled = useWorkspace.getState().customTheme) {
  const request = ++themeRequest
  const id = "vialo-custom-theme"
  const previous = document.getElementById(id)
  if (!enabled) {
    if (previous) await changeAppearance(() => {
      if (request === themeRequest) previous.remove()
    })
    return "off"
  }
  try {
    const css = await api.readCustomTheme()
    if (request !== themeRequest) return "stale"
    if (previous?.textContent !== css) await changeAppearance(() => {
      if (request !== themeRequest) return
      const style = previous ?? document.createElement("style")
      style.id = id
      style.textContent = css
      if (!style.isConnected) document.head.appendChild(style)
    })
    return request === themeRequest ? "loaded" : "stale"
  } catch {
    return request === themeRequest ? "error" : "stale"
  }
}
