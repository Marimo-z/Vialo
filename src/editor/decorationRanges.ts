type Range = { from: number; to: number }
export type StyleSpan = Range & { className: string }

export function takeReplaces<T extends Range>(spans: readonly T[]): T[] {
  const sorted = [...spans].sort((a, b) => a.from - b.from || b.to - a.to)
  const accepted: T[] = []
  let end = -1
  for (const span of sorted) {
    if (span.to <= span.from || span.from < end) continue
    accepted.push(span)
    end = span.to
  }
  return accepted
}

// Accepted replacements are sorted and disjoint. Advance through them once
// as the style sweep moves forward, even when styles overlap or nest.
export function paintVisible(styles: readonly StyleSpan[], holes: readonly Range[]): { from: number; to: number; classes: string[] }[] {
  type Event = { pos: number; close: boolean; className: string }
  const events: Event[] = []
  for (const style of styles) {
    if (style.to <= style.from) continue
    events.push({ pos: style.from, close: false, className: style.className })
    events.push({ pos: style.to, close: true, className: style.className })
  }
  events.sort((a, b) => a.pos - b.pos || Number(b.close) - Number(a.close))
  const active = new Map<string, number>()
  const pieces: { from: number; to: number; classes: string[] }[] = []
  let cursor = events[0]?.pos ?? 0
  let hole = 0
  let index = 0
  while (index < events.length) {
    const pos = events[index].pos
    if (cursor < pos && active.size) {
      while (hole < holes.length && holes[hole].from < pos) {
        const gap = holes[hole]
        if (cursor < gap.from) pieces.push({ from: cursor, to: gap.from, classes: [...active.keys()] })
        cursor = Math.max(cursor, gap.to)
        if (gap.to > pos) break
        hole++
      }
      if (cursor < pos) pieces.push({ from: cursor, to: pos, classes: [...active.keys()] })
    }
    cursor = pos
    while (index < events.length && events[index].pos === pos) {
      const event = events[index]
      const count = active.get(event.className) ?? 0
      if (event.close) {
        if (count <= 1) active.delete(event.className)
        else active.set(event.className, count - 1)
      } else {
        active.set(event.className, count + 1)
      }
      index += 1
    }
  }
  return pieces
}
