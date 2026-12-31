import type { MarkdownConfig } from "@lezer/markdown"
import type MarkdownIt from "markdown-it"

// CommonMark rejects closing stars between punctuation and a Han character.
// Accept plain CJK labels without adding spaces to the saved document.
const strongLabel =
  /\*\*([^\s*\\`[\]<>\n](?:[^*\\`[\]<>\n]*?)[：:，。！？、；）】」』])\*\*(?=[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])/uy
function labelAt(source: string, at: number) {
  if (source[at - 1] === "*" || source[at + 1] !== "*") return
  strongLabel.lastIndex = at
  return strongLabel.exec(source)?.[1]
}

export const cjkStrong: MarkdownConfig = {
  parseInline: [
    {
      name: "CjkStrongLabel",
      before: "Emphasis",
      parse(cx, next, start) {
        if (next !== 42) return -1
        const text = labelAt(cx.text, start - cx.offset)
        if (!text) return -1
        const end = start + text.length + 4
        return cx.addElement(
          cx.elt("StrongEmphasis", start, end, [
            cx.elt("EmphasisMark", start, start + 2),
            cx.elt("EmphasisMark", end - 2, end),
          ]),
        )
      },
    },
  ],
}

export function enableCjkStrong(md: MarkdownIt) {
  md.inline.ruler.before("emphasis", "cjk_strong_label", (state, silent) => {
    if (state.src[state.pos] !== "*") return false
    const text = labelAt(state.src, state.pos)
    if (!text || state.pos + text.length + 4 > state.posMax) return false
    if (!silent) {
      state.push("strong_open", "strong", 1).markup = "**"
      state.push("text", "", 0).content = text
      state.push("strong_close", "strong", -1).markup = "**"
    }
    state.pos += text.length + 4
    return true
  })
}
