export function isUrl(text: string): boolean {
  const value = text.trim()
  if (!value || /\s/.test(value)) return false
  return /^(https?:\/\/|mailto:|www\.)/i.test(value)
}

export function formatSmartPaste(text: string, selected: string): string | null {
  const raw = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n")
  const trimmed = raw.trim()
  if (!trimmed) return null

  if (isUrl(trimmed)) {
    const url = trimmed.startsWith("www.") ? `https://${trimmed}` : trimmed
    if (selected.trim()) return `[${selected}](${url})`
    return `<${url}>`
  }

  const lines = raw.split("\n")
  if (lines.length < 2) return null
  if (lines.every((line) => !line.trim())) return null
  if (lines.some((line) => /^(\s*[-*+] |\s*\d+\. |\s*#|> |\|)/.test(line))) return null

  return lines
    .map((line) => line.trimEnd())
    .filter((line) => line.trim())
    .map((line) => `- ${line.trimStart()}`)
    .join("\n")
}
