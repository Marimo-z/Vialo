/** Estimate display columns without measuring layout on every keystroke.
 * Count CJK as two columns and Latin letters/digits as one. */
export function tableCellSize(text: string) {
  // An image path or srcset says nothing about the width of its thumbnail.
  if (/^\s*(?:<picture\b|<img\b|!\[[^\]]*\]\()/i.test(text)) return null
  let width = 0
  for (const char of text.trim()) {
    width += /[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff01-\uff60]/.test(char) ? 2 : 1
    if (width > 16) return "prose"
  }
  return width > 4 ? "label" : null
}
