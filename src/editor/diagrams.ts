export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    switch (character) {
      case "&":
        return "&amp;"
      case "<":
        return "&lt;"
      case ">":
        return "&gt;"
      case '"':
        return "&quot;"
      default:
        return "&#39;"
    }
  })
}

function loadKatexCss() {
  if (typeof window === "undefined") return
  void import("katex/dist/katex.min.css").catch(() => undefined)
}

export function renderKatex(tex: string, displayMode: boolean): HTMLElement {
  const host = document.createElement(displayMode ? "div" : "span")
  host.className = displayMode ? "vp-math vp-math-block" : "vp-math vp-math-inline"
  loadKatexCss()
  host.textContent = tex
  void import("./katex").then(({ katexToHtml }) => {
    host.innerHTML = katexToHtml(tex, displayMode)
    const error = host.querySelector(".katex-error")
    if (error) {
      host.dataset.tip = error.getAttribute("title") || tex
      error.removeAttribute("title")
      host.setAttribute("aria-invalid", "true")
    }
  }).catch(() => { /* Leave the original formula visible. */ })
  return host
}

export async function renderMermaidSvg(source: string): Promise<string> {
  const mod = await import("mermaid")
  const mermaid = mod.default
  const dark = typeof document !== "undefined" && document.documentElement.dataset.theme === "dark"
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: "strict",
    theme: dark ? "dark" : "default",
  })
  const id = `vialo-mmd-${Math.random().toString(36).slice(2)}`
  const { svg } = await mermaid.render(id, source.trim())
  return svg
}

export function renderMermaid(source: string, host: HTMLElement) {
  host.className = "vp-mermaid"
  host.textContent = "…"
  return renderMermaidSvg(source)
    .then((svg) => {
      if (host.isConnected) host.innerHTML = svg
    })
    .catch(() => {
      if (host.isConnected) host.textContent = source
    })
}

const MERMAID_BLOCK = /<div class="vp-mermaid" data-mermaid="([^"]*)"><\/div>/g

/** Replace mermaid placeholders produced by renderMarkdown with SVG. */
export async function embedMermaid(html: string): Promise<string> {
  const matches = [...html.matchAll(MERMAID_BLOCK)]
  if (!matches.length) return html
  let next = html
  for (const [index, match] of matches.entries()) {
    const source = decodeURIComponent(match[1] ?? "")
    try {
      const svg = await renderMermaidSvg(source)
      next = next.replace(match[0], `<div class="vp-mermaid">${svg}</div>`)
    } catch {
      next = next.replace(match[0], `<aside role="note">Mermaid #${index + 1} · 渲染失败 / Rendering failed</aside><pre><code class="language-mermaid">${escapeHtml(source)}</code></pre>`)
    }
  }
  return next
}

/** Fill `.vp-mermaid[data-mermaid]` nodes already in the document. */
export function enhanceMermaid(root: ParentNode) {
  for (const node of root.querySelectorAll<HTMLElement>(".vp-mermaid[data-mermaid]")) {
    if (node.dataset.rendered === "1") continue
    const source = decodeURIComponent(node.dataset.mermaid || "")
    node.dataset.rendered = "1"
    renderMermaid(source, node)
  }
}

export function fenceInfo(line: string): string {
  const match = /^`{3,}\s*([^\s`]*)/.exec(line.trim())
  return (match?.[1] ?? "").toLowerCase()
}

/** Find block $$...$$ and inline $...$ ranges that do not overlap active selection. */
export function findMathRanges(text: string): { from: number; to: number; tex: string; display: boolean }[] {
  const ranges: { from: number; to: number; tex: string; display: boolean }[] = []
  const block = /\$\$([\s\S]+?)\$\$/g
  let match: RegExpExecArray | null
  while ((match = block.exec(text))) {
    ranges.push({ from: match.index, to: match.index + match[0].length, tex: match[1].trim(), display: true })
  }
  const blocked = ranges.map((range) => ({ from: range.from, to: range.to }))
  const inline = /(^|[^$])\$([^$\n]+?)\$(?!\$)/g
  while ((match = inline.exec(text))) {
    const dollar = match.index + match[1].length
    const from = dollar
    const to = dollar + match[2].length + 2
    if (blocked.some((range) => from < range.to && to > range.from)) continue
    ranges.push({ from, to, tex: match[2].trim(), display: false })
  }
  return ranges.sort((a, b) => a.from - b.from || b.to - a.to)
}
