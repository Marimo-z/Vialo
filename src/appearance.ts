import { api, type ContentWidth, type ThemeChoice } from "./api"
import { currentLang } from "./i18n"
import { useWorkspace } from "./store"

const WIDTH_MAP: Record<ContentWidth, string> = {
  narrow: "600px",
  normal: "720px",
  wide: "880px",
}

/** Apply light/dark from an explicit choice or the OS preference. */
export function applyTheme(theme: ThemeChoice) {
  const dark =
    theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches)
  document.documentElement.dataset.theme = dark ? "dark" : "light"
  applyDocumentLang()
}

export function applyDocumentLang() {
  document.documentElement.lang = currentLang() === "zh" ? "zh-CN" : "en"
}

export function applyTypography(
  fontSize = useWorkspace.getState().fontSize,
  contentWidth = useWorkspace.getState().contentWidth,
) {
  const root = document.documentElement.style
  root.setProperty("--editor-font-size", `${fontSize}px`)
  root.setProperty("--content-width", WIDTH_MAP[contentWidth] ?? WIDTH_MAP.normal)
  root.setProperty("--content-pad-x", contentWidth === "wide" ? "48px" : contentWidth === "narrow" ? "36px" : "40px")
  root.setProperty("--content-pad-y", fontSize >= 21 ? "64px" : "56px")
}

/** Inject or clear the user theme CSS from the app config folder. */
export async function applyCustomTheme(enabled = useWorkspace.getState().customTheme) {
  const style = document.getElementById("vialo-custom-theme") ?? document.createElement("style")
  style.id = "vialo-custom-theme"
  if (!style.parentElement) document.head.appendChild(style)
  if (!enabled) {
    style.textContent = ""
    return
  }
  try {
    style.textContent = await api.readCustomTheme()
  } catch {
    style.textContent = ""
  }
}
