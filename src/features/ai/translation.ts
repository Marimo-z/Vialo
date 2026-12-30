import { storePreference } from "../../shared/portable"
const key = "vialo.translation.language"

// Missing follows the operating system. An explicit empty value means manual entry.
export function translationPreference(): string | null {
  try { return localStorage.getItem(key) } catch { return null }
}

export function systemLanguage() {
  const locale = navigator.language || "en"
  try {
    return new Intl.DisplayNames([locale], { type: "language" }).of(locale) || locale
  } catch { return locale }
}

export function translationTarget() {
  return translationPreference()?.trim() ?? systemLanguage()
}

export function saveTranslationLanguage(value: string | null) {
  if (value === null) storePreference(key, null)
  else storePreference(key, value.trim())
}
