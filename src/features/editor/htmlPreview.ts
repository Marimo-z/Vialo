const ALLOWED = new Set([
  "A", "ABBR", "B", "BLOCKQUOTE", "BR", "CENTER", "CODE", "DIV", "EM", "H1", "H2", "H3", "H4", "H5", "H6",
  "HR", "I", "IMG", "LI", "OL", "P", "PRE", "SMALL", "SPAN", "STRONG", "SUB", "SUP", "TABLE", "TBODY",
  "TD", "TH", "THEAD", "TR", "UL",
])

const ALLOWED_ATTR = new Set([
  "align", "alt", "class", "height", "href", "id", "name", "rel", "src", "target", "title", "width",
])

/** Keep README-style HTML previewable while stripping scripts and handlers. */
export function sanitizePreviewHtml(source: string): string {
  const parsed = new DOMParser().parseFromString(`<div id="vialo-html-root">${source}</div>`, "text/html")
  const root = parsed.getElementById("vialo-html-root")
  if (!root) return ""

  const walk = (node: ParentNode) => {
    for (const child of [...node.childNodes]) {
      if (child.nodeType === Node.COMMENT_NODE) {
        child.parentNode?.removeChild(child)
        continue
      }
      if (!(child instanceof HTMLElement)) {
        if (child.nodeType === Node.ELEMENT_NODE) child.remove()
        continue
      }
      if (!ALLOWED.has(child.tagName)) {
        if (/^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED|LINK|META|BASE|FORM|INPUT|BUTTON|TEXTAREA|SELECT)$/i.test(child.tagName)) {
          child.remove()
          continue
        }
        // Clean descendants before moving them outside this traversal snapshot.
        walk(child)
        while (child.firstChild) node.insertBefore(child.firstChild, child)
        child.remove()
        continue
      }
      for (const attr of [...child.attributes]) {
        const name = attr.name.toLowerCase()
        const value = attr.value.trim().replace(/[\t\n\r]/g, "")
        if (
          !ALLOWED_ATTR.has(name) ||
          name.startsWith("on") ||
          /^(javascript|vbscript|data):/i.test(value)
        ) {
          child.removeAttribute(attr.name)
        }
      }
      if (child.tagName === "A") {
        const href = child.getAttribute("href")?.trim() ?? ""
        if (!href || /^(javascript|vbscript|data):/i.test(href)) child.removeAttribute("href")
        else child.setAttribute("rel", "noopener noreferrer")
      }
      const align = child.getAttribute("align")
      if (align) child.style.textAlign = align
      walk(child)
    }
  }

  walk(root)
  return root.innerHTML
}
