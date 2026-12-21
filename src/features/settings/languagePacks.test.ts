import { afterEach, expect, it } from "vitest"
import { LANG_CODES } from "../../shared/api"
import { bindLocaleReader, htmlLang, languageTemplate, loadPacks, parsePack, t } from "../../shared/i18n"

const french = { name: "Français", locale: "fr-FR", fallback: "en", translations: { menuFile: "Fichier" } }

afterEach(() => {
  loadPacks({})
  bindLocaleReader(() => "system")
})

it.each(LANG_CODES)("round trips the %s template", lang => {
  bindLocaleReader(() => lang)
  const template = languageTemplate("1.2.0")
  expect(parsePack(JSON.stringify(template))).toEqual(template)
})

it("loads a partial pack, isolates malformed files and preserves built-ins", () => {
  loadPacks({ "fr-fr": JSON.stringify(french), broken: "{" })
  bindLocaleReader(() => "custom:fr-fr")
  expect(htmlLang()).toBe("fr-FR")
  expect(t("menuFile")).toBe("Fichier")
  expect(t("menuEdit")).toBe("Edit")
  bindLocaleReader(() => "en")
  expect(t("menuFile")).toBe("File")
})

it("rejects invalid language metadata, translations and mismatched placeholders", () => {
  for (const change of [{locale: "../xx"}, {locale: "fr-a"}, {fallback: "fr"}, {translations: {menuFile: false}},
    {translations: {refCount: "Count"}}, {translations: {refCount: "{number}"}}, {translations: {}}]) {
    expect(() => parsePack(JSON.stringify({...french, ...change}))).toThrow()
  }
})
