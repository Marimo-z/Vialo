export const encodings = {
  utf8: "UTF-8", "utf8-bom": "UTF-8 BOM", utf16le: "UTF-16 LE", utf16be: "UTF-16 BE",
  gbk: "GBK", gb18030: "GB18030", big5: "Big5", shift_jis: "Shift_JIS",
  "euc-jp": "EUC-JP", "euc-kr": "EUC-KR", "windows-1252": "Windows-1252", "windows-1251": "Windows-1251",
} as const
export type TextEncoding = keyof typeof encodings
export type Priority = TextEncoding | "system"
export const encodingIds = Object.keys(encodings) as TextEncoding[]
export const encodingLabel = (id: TextEncoding = "utf8") => encodings[id]
export const legacy = (id?: TextEncoding) => !!id && !id.startsWith("utf")
export function systemEncoding(locale: string): TextEncoding {
  if (/^zh-(TW|HK|MO|Hant)/i.test(locale)) return "big5"
  switch (locale.split("-")[0]) {
    case "zh": return "gbk"
    case "ja": return "shift_jis"
    case "ko": return "euc-kr"
    case "ru": case "uk": case "bg": case "be": return "windows-1251"
    default: return "windows-1252"
  }
}
export const isImage = (path?: string | null) => /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(path ?? "")
export const isViewer = (path?: string | null) => isImage(path) || /\.(log|json|ya?ml|ini)$/i.test(path ?? "")
export const isPlain = (path?: string | null) => /\.txt$/i.test(path ?? "") || isViewer(path)
