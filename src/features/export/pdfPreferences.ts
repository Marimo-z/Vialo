import { clampFontSize, normalizeEditorFont, normalizeLineHeight, normalizeMonoFont } from "../settings/appearance"
import { useWorkspace } from "../workspace/store"

export type Typography = { editorFont: string; monoFont: string; fontSize: number; lineHeight: number }
export type PdfPreferences = Typography & { follow: boolean; title: boolean; date: boolean; numbers: boolean }
export const pdfKey = "vialo.pdf.v1"

export function pdfPreferences(): PdfPreferences {
  const current = useWorkspace.getState()
  let saved: Partial<PdfPreferences> = {}
  try { saved = JSON.parse(localStorage.getItem(pdfKey) || "{}") ?? {} } catch { /* use defaults */ }
  const follow = saved.follow !== false
  const typography = follow ? current : saved
  return {
    follow, title: saved.title === true, date: saved.date === true, numbers: saved.numbers === true,
    editorFont: normalizeEditorFont(typography.editorFont),
    monoFont: normalizeMonoFont(typography.monoFont),
    fontSize: clampFontSize(typography.fontSize ?? current.fontSize),
    lineHeight: normalizeLineHeight(typography.lineHeight ?? current.lineHeight),
  }
}
