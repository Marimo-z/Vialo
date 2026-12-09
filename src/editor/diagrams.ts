let katexReady: Promise<typeof import("katex")> | null = null

function loadKatex() {
  if (!katexReady) {
    katexReady = Promise.all([import("katex"), import("katex/dist/katex.min.css")]).then(([mod]) => mod)
  }
  return katexReady
}

export function renderKatex(tex: string, displayMode: boolean): HTMLElement {
  const host = document.createElement(displayMode ? "div" : "span")
  host.className = displayMode ? "vp-math vp-math-block" : "vp-math vp-math-inline"
  host.textContent = tex
  void loadKatex()
    .then((katex) => {
      if (!host.isConnected) return
      host.textContent = ""
      try {
        katex.default.render(tex, host, { throwOnError: false, displayMode, output: "html" })
      } catch {
        host.textContent = tex
      }
    })
    .catch(() => {
      if (host.isConnected) host.textContent = tex
    })
  return host
}

export function renderMermaid(source: string, host: HTMLElement) {
  host.className = "vp-mermaid"
  host.textContent = "…"
  void import("mermaid")
    .then(async (mod) => {
      const mermaid = mod.default
      const dark = document.documentElement.dataset.theme === "dark"
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: "strict",
        theme: dark ? "dark" : "default",
      })
      const id = `vialo-mmd-${Math.random().toString(36).slice(2)}`
      const { svg } = await mermaid.render(id, source.trim())
      if (host.isConnected) host.innerHTML = svg
    })
    .catch(() => {
      if (host.isConnected) host.textContent = source
    })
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
