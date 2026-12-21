// Match the native search's ASCII folding without changing UTF-16 offsets.
export function searchRanges(text: string, query: string, sensitive = false) {
  const ranges: { from: number; to: number }[] = []
  if (!query) return ranges
  const fold = (value: string) => value.replace(/[A-Z]/g, char => char.toLowerCase())
  const needle = sensitive ? query : fold(query)
  const source = !sensitive && /[a-z]/.test(needle) ? fold(text) : text
  for (let from = source.indexOf(needle); from >= 0; from = source.indexOf(needle, from + needle.length)) {
    ranges.push({ from, to: from + needle.length })
  }
  return ranges
}
