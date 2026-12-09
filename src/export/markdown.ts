import MarkdownIt from "markdown-it"

const markdown = new MarkdownIt({
  // Keep raw HTML escaped for preview/export; live preview still parses safe <img> tags itself.
  html: false,
  linkify: true,
  breaks: false,
  typographer: false,
})

markdown.core.ruler.after("inline", "vialo_tasks", (state) => {
  const tokens = state.tokens
  for (let index = 2; index < tokens.length; index += 1) {
    if (tokens[index].type !== "inline") continue
    if (tokens[index - 1]?.type !== "paragraph_open" || tokens[index - 2]?.type !== "list_item_open") continue
    const children = tokens[index].children
    if (!children?.length || children[0].type !== "text") continue
    const match = /^\[([ xX])\]\s+/.exec(children[0].content)
    if (!match) continue
    children[0].content = children[0].content.slice(match[0].length)
    const token = new state.Token("vialo_task", "input", 0)
    token.meta = { checked: match[1].toLowerCase() === "x" }
    children.unshift(token)
  }
})

markdown.renderer.rules.vialo_task = (tokens, index) => {
  const checked = tokens[index].meta?.checked ? " checked" : ""
  return `<input type="checkbox" disabled${checked}> `
}

export function renderMarkdown(source: string): string {
  return markdown.render(source.replace(/\r\n/g, "\n").replace(/\r/g, "\n"))
}
