import type MarkdownIt from "markdown-it"

// Consume a complete picture before markdown-it splits it into unrelated HTML tags.
// Build an image token from selected attributes only. Never insert the input HTML.
const imageTag = /^(?:<picture\b[^>]*>\s*(?:<source\b[^>]*>\s*)*<img\b[^>]*>\s*<\/picture\s*>|<img\b[^>]*>)/i

export function enableInlineImages(md: MarkdownIt) {
  md.inline.ruler.before("html_inline", "inline_picture", (state, silent) => {
    if (state.src[state.pos] !== "<" || typeof document === "undefined") return false
    const tag = imageTag.exec(state.src.slice(state.pos, state.posMax))?.[0]
    if (!tag) return false
    const template = document.createElement("template")
    template.innerHTML = tag
    const img = template.content.querySelector("img")
    const fallback = img?.getAttribute("src")?.trim()
    const safe = (url: string) => !/[\u0000-\u001f]/.test(url) && !/^(?:data|javascript|vbscript):/i.test(url)
    if (!img || !fallback || !safe(fallback)) return false
    if (!silent) {
      const theme = document.documentElement.dataset.theme === "dark" ? "dark" : "light"
      let src = fallback
      for (const source of template.content.querySelectorAll("picture > source[srcset]")) {
        const media = source.getAttribute("media")?.trim()
        if (media && /^\(\s*prefers-color-scheme\s*:\s*(dark|light)\s*\)$/i.exec(media)?.[1].toLowerCase() !== theme) continue
        const candidate = source.getAttribute("srcset")!.trim().split(/[\s,]/)[0]
        if (!candidate || !safe(candidate)) continue
        src = candidate
        break
      }
      const token = state.push("image", "img", 0)
      token.attrSet("src", src)
      token.attrSet("alt", "")
      const alt = new state.Token("text", "", 0)
      alt.content = img.getAttribute("alt") ?? ""
      token.children = [alt]
      if (src !== fallback) token.attrSet("data-image-fallback", fallback)
      for (const key of ["width", "height", "title"]) {
        const value = img.getAttribute(key)
        if (value && (key === "title" || /^\d{1,4}%?$/.test(value))) token.attrSet(key, value)
      }
    }
    state.pos += tag.length
    return true
  })
}
