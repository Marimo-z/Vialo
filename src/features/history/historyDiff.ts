import { compareDraft, type Change } from "../ai/diff"

// Anchor unchanged paragraphs before running the bounded character diff.
// Subdivide long paragraphs as well, including documents with no newlines.
function blocks(text: string) {
  return text.match(/[^\n]{1,192}\n?|\n/gu) ?? []
}

export function historyDiff(old: string, current: string): Change[] {
  // Very large pastes can contain millions of short lines. Avoid a DOM
  // node per edit or a line index larger than the document itself.
  if (old.length + current.length > 2_000_000) return [{ before: old, after: current }]
  if (old.length + current.length < 1300) return compareDraft(old, current)
  // A change in the first sentence can shift every fixed-size block of
  // a single long paragraph. Anchor on the unchanged middle in that case.
  if (old.length > 1200 && !old.includes("\n")) {
    let mid = Math.floor(old.length / 2)
    if (/[\uDC00-\uDFFF]/.test(old[mid])) mid--
    const sample = old.slice(mid, mid + 96)
    const match = current.indexOf(sample)
    if (match >= 0 && current.indexOf(sample, match + 1) < 0) {
      const left = compareDraft(old.slice(0, mid), current.slice(0, match))
      const right = compareDraft(old.slice(mid), current.slice(match))
      return [...left, ...right]
    }
  }
  const a = blocks(old), b = blocks(current)
  const offsets = new Map<string, number>()
  b.forEach((line, i) => offsets.set(line, offsets.has(line) ? -1 : i))
  const result: Change[] = []
  function append(part: Change) {
    const last = result.at(-1)
    if (last && (last.before === last.after) === (part.before === part.after)) {
      last.before += part.before
      last.after += part.after
    } else result.push(part)
  }
  let left = 0, right = 0, budget = 4_000_000
  function changed(i: number, j: number) {
    if (i === left && j === right) return
    const before = a.slice(left, i).join(""), after = b.slice(right, j).join("")
    const cost = Math.min(500_000, (before.length + 1) * (after.length + 1))
    if (budget > 0 && before.length + after.length < 100_000) {
      budget -= cost
      compareDraft(before, after).forEach(append)
    } else append({ before, after })
  }
  for (let i = 0; i < a.length; i++) {
    const aligned = right + i - left
    const j = b[aligned] === a[i] ? aligned : offsets.get(a[i]) ?? -1
    if (j < right) continue
    changed(i, j)
    append({ before: a[i], after: a[i] })
    left = i + 1
    right = j + 1
  }
  changed(a.length, b.length)
  return result
}
