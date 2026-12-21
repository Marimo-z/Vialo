export type Change = { before: string; after: string }

// Bound the LCS matrix. For large rewrites keep the shared edges and
// present the changed middle as one reversible block.
export function compareDraft(original: string, draft: string): Change[] {
  const a = Array.from(original), b = Array.from(draft)
  let start = 0, end = 0
  while (start < a.length && a[start] === b[start]) start++
  while (end < Math.min(a.length, b.length) - start && a[a.length - end - 1] === b[b.length - end - 1]) end++
  const x = a.slice(start, a.length - end), y = b.slice(start, b.length - end)
  const parts: Change[] = []
  function push(before: string, after: string) {
    if (!before && !after) return
    const last = parts[parts.length - 1]
    if (last && (last.before === last.after) === (before === after)) {
      last.before += before
      last.after += after
    } else parts.push({ before, after })
  }
  const prefix = a.slice(0, start).join("")
  push(prefix, prefix)
  const width = y.length + 1
  if ((x.length + 1) * width > 500_000) push(x.join(""), y.join(""))
  else {
    const lengths = new Uint32Array((x.length + 1) * width)
    for (let i = x.length - 1; i >= 0; i--) {
      for (let j = y.length - 1; j >= 0; j--) {
        const k = i * width + j
        lengths[k] = x[i] === y[j] ? 1 + lengths[k + width + 1] : Math.max(lengths[k + width], lengths[k + 1])
      }
    }
    let i = 0, j = 0
    while (i < x.length || j < y.length) {
      const k = i * width + j
      if (x[i] === y[j]) push(x[i++], y[j++])
      else if (j === y.length || (i < x.length && lengths[k + width] >= lengths[k + 1])) push(x[i++], "")
      else push("", y[j++])
    }
  }
  const suffix = a.slice(a.length - end).join("")
  push(suffix, suffix)
  return parts
}
