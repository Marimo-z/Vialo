import type { EditorState } from "@codemirror/state"

/** Keep multi-line chrome (code / quote / HTML / frontmatter) fully bright in focus mode. */
const ACTIVE_BLOCK_KEYS = ["vp-code-line", "vp-html-source", "vp-quote", "vp-fm"] as const

export function expandActiveBlocks(doc: EditorState["doc"], lines: Map<number, Set<string>>) {
  const seeds = [...lines.entries()].filter(([, classes]) => classes.has("vp-active")).map(([from]) => from)
  for (const from of seeds) {
    const classes = lines.get(from)
    if (!classes) continue
    const key = ACTIVE_BLOCK_KEYS.find((name) => classes.has(name))
    if (!key) continue
    const lineNo = doc.lineAt(from).number
    for (let n = lineNo - 1; n >= 1; n -= 1) {
      const pos = doc.line(n).from
      const set = lines.get(pos)
      if (!set?.has(key)) break
      set.add("vp-active")
    }
    for (let n = lineNo + 1; n <= doc.lines; n += 1) {
      const pos = doc.line(n).from
      const set = lines.get(pos)
      if (!set?.has(key)) break
      set.add("vp-active")
    }
  }
}
