import type MarkdownIt from "markdown-it"

/** Recognize math before collecting headings, without disturbing source line maps. */
export function markdownMath(md: MarkdownIt) {
  md.block.ruler.before("lheading", "vialo_math_block", (state, line, end, silent) => {
    if (state.sCount[line] - state.blkIndent >= 4) return false
    const row = (n: number) => state.src.slice(state.bMarks[n] + state.tShift[n], state.eMarks[n])
    const first = row(line)
    if (!first.startsWith("$$")) return false
    let last = line
    if (first.indexOf("$$", 2) === -1) {
      do { last++ } while (last < end && (state.isEmpty(last) || state.sCount[last] >= state.blkIndent) && !row(last).includes("$$"))
      if (last >= end || state.sCount[last] < state.blkIndent) return false
    }
    const closing = row(last)
    const close = closing.indexOf("$$", last === line ? 2 : 0)
    if (close < 0 || closing.slice(close + 2).trim()) return false
    if (!silent) {
      const token = state.push("vialo_math_block", "", 0)
      token.map = [line, last + 1]
      token.content = state.getLines(line, last + 1, state.blkIndent, false).trim().slice(2, -2)
      state.line = last + 1
    }
    return true
  }, { alt: ["paragraph", "reference"] })

  md.inline.ruler.before("escape", "vialo_math_inline", (state, silent) => {
    if (state.src[state.pos] !== "$") return false
    const mark = state.src[state.pos + 1] === "$" ? "$$" : "$"
    const start = state.pos + mark.length
    const end = state.src.indexOf(mark, start)
    if (end <= start || end + mark.length > state.posMax) return false
    const tex = state.src.slice(start, end)
    if (mark === "$" && (tex.includes("\n") || state.src[end + 1] === "$")) return false
    if (!silent) {
      const token = state.push("vialo_math_inline", "", 0)
      token.content = tex
      token.markup = mark
    }
    state.pos = end + mark.length
    return true
  })
}
