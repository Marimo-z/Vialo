import { t } from "../../shared/i18n"
import { storePreference } from "../../shared/portable"

export const formats = ["pdf", "html", "bare", "png", "docx", "odt", "rtf", "epub", "latex", "mediawiki", "rst", "textile", "opml"] as const
export type Format = typeof formats[number]
export type Section = Format | "general"
export const formatLabel = (id: Section) => ({
  general: t("exportGeneral"), pdf: "PDF", html: "HTML", bare: t("bareFormat"), png: t("pngFormat"),
  docx: "Word (.docx)", odt: "OpenOffice (.odt)", rtf: "RTF", epub: "EPUB", latex: "LaTeX",
  mediawiki: "MediaWiki", rst: "reStructuredText", textile: "Textile", opml: "OPML",
})[id]

export const papers = { A4: [210,297], A5: [148,210], A3: [297,420], Letter: [215.9,279.4], Legal: [215.9,355.6] } as const
export const defaults = {
  after: "inherit", paper: "A4" as keyof typeof papers, top: 16, bottom: 16, left: 18, right: 18,
  chapters: false, embed: false, theme: "light", paged: false, width: 1440, background: "#ffffff",
  reference: "", toc: false, numbered: false, author: "", title: "", cover: "", level: 1,
  standalone: true, wrap: false, columns: 80, notes: true, copyImages: true, sourceMath: true,
}
export type Options = typeof defaults
const key = "vialo.export.v1"
function stored(): Partial<Record<Section, Partial<Options>>> {
  try { return JSON.parse(localStorage.getItem(key) || "{}") ?? {} } catch { return {} }
}
export function optionsFor(section: Section): Options {
  const opts = { ...defaults }
  const saved = stored()[section]
  if (saved) for (const name of Object.keys(defaults) as (keyof Options)[]) {
    if (typeof saved[name] === typeof defaults[name]) Object.assign(opts, { [name]: saved[name] })
  }
  if (!Object.hasOwn(papers, opts.paper)) opts.paper = "A4"
  for (const side of ["top","right","bottom","left"] as const) opts[side] = Math.max(10, Math.min(50, opts[side]))
  if (![960,1440,1920,2560].includes(opts.width)) opts.width = 1440
  return opts
}
export function saveOptions(section: Section, patch?: Partial<Options>) {
  const data = { ...stored(), [section]: patch ? { ...optionsFor(section), ...patch } : undefined }
  storePreference(key, JSON.stringify(data))
}
export function afterExport(id: Format, reveal: boolean) {
  const action = optionsFor(id).after
  return action === "inherit" ? (reveal ? "folder" : "none") : action
}
export function openExportMenu() {
  window.dispatchEvent(new Event("vialo-export-menu"))
}
