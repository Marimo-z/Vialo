export type Heading = {
  level: number
  text: string
  line: number
  pos: number
}

export function extractOutline(markdown: string): Heading[] {
  const source = markdown.replace(/\r\n/g, "\n").replace(/\r/g, "\n")
  const lines = source.split("\n")
  const headings: Heading[] = []
  let offset = 0
  let startLine = 0
  if (lines[0]?.trim() === "---") {
    const close = lines.findIndex((line, index) => index > 0 && line.trim() === "---")
    if (close > 0) startLine = close + 1
  }
  for (let index = 0; index < startLine; index += 1) offset += lines[index].length + 1
  let inFence = false
  let fenceChar = ""
  let fenceLength = 0

  for (let index = startLine; index < lines.length; index += 1) {
    const line = lines[index]
    const fence = /^( {0,3})(`{3,}|~{3,})(.*)$/.exec(line)
    if (fence) {
      const marker = fence[2]
      if (!inFence) {
        inFence = true
        fenceChar = marker[0]
        fenceLength = marker.length
      } else if (marker[0] === fenceChar && marker.length >= fenceLength && fence[3].trim() === "") {
        inFence = false
      }
      offset += line.length + 1
      continue
    }

    if (!inFence) {
      const atx = /^( {0,3})(#{1,6})[ \t]+(.+?)\s*$/.exec(line)
      if (atx) {
        const text = atx[3].replace(/\s+#+\s*$/, "").trim()
        if (text) {
          headings.push({
            level: atx[2].length,
            text,
            line: index + 1,
            pos: offset,
          })
        }
        offset += line.length + 1
        continue
      }

      const next = lines[index + 1]
      const setext = next ? /^( {0,3})(=+|-+)\s*$/.exec(next) : null
      if (setext && line.trim() && !line.includes("|")) {
        headings.push({
          level: setext[2].startsWith("=") ? 1 : 2,
          text: line.trim(),
          line: index + 1,
          pos: offset,
        })
      }
    }

    offset += line.length + 1
  }

  return headings
}

export function outlineHasChildren(headings: Heading[], index: number): boolean {
  const current = headings[index]
  const next = headings[index + 1]
  return !!current && !!next && next.level > current.level
}

/** A heading is hidden when any stricter ancestor is collapsed. */
export function outlineIsVisible(headings: Heading[], index: number, collapsed: ReadonlySet<number>): boolean {
  const current = headings[index]
  if (!current) return false
  let floor = current.level
  for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
    const parent = headings[cursor]
    if (parent.level >= floor) continue
    if (collapsed.has(parent.pos)) return false
    floor = parent.level
    if (floor <= 1) break
  }
  return true
}
