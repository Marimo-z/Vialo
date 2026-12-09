import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react"
import { documents } from "../docs"
import { enhanceMermaid } from "../editor/diagrams"
import { renderMarkdown } from "../export/markdown"
import { resolveDisplayImageSrc } from "../lib/imageSrc"
import { useWorkspace } from "../store"
import { openLink } from "../workspace"

const previewScrolls = new Map<string, number>()

async function rewriteImages(html: string, noteDir: string): Promise<string> {
  const tags = html.match(/<img\b[^>]*>/g) ?? []
  if (!tags.length) return html
  const map = new Map<string, string>()
  await Promise.all(
    tags.map(async (tag) => {
      const match = /\ssrc="([^"]*)"/.exec(tag)
      if (!match) return
      const src = match[1]
      if (map.has(src)) return
      map.set(src, await resolveDisplayImageSrc(noteDir, src))
    }),
  )
  return html.replace(/<img\b[^>]*>/g, (tag) =>
    tag.replace(/\ssrc="([^"]*)"/, (_match, src: string) => ` src="${map.get(src) ?? src}"`),
  )
}

export function PreviewPane({ id, noteDir }: { id: string; noteDir: string }) {
  const text = useSyncExternalStore(
    (listener) => documents.subscribe(listener),
    () => documents.get(id)?.text ?? "",
    () => "",
  )
  const localeEpoch = useWorkspace((state) => state.localeEpoch)
  const inlineMath = useWorkspace((state) => state.inlineMath)
  const blockMath = useWorkspace((state) => state.blockMath)
  const mermaidDiagrams = useWorkspace((state) => state.mermaidDiagrams)
  const [rendered, setRendered] = useState<{ id: string; html: string } | null>(null)
  const [jump, setJump] = useState<{ id: string; slug: string } | null>(null)
  const html = rendered?.id === id ? rendered.html : ""
  const articleRef = useRef<HTMLElement>(null)
  const paneRef = useRef<HTMLDivElement>(null)
  const activeId = useRef(id)

  useEffect(() => {
    let cancelled = false
    const timer = window.setTimeout(() => {
      const rendered = renderMarkdown(text, { inlineMath, blockMath, mermaidDiagrams })
      void rewriteImages(rendered, noteDir).then((next) => {
        if (!cancelled) setRendered({ id, html: next })
      })
    }, 150)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [id, text, noteDir, localeEpoch, inlineMath, blockMath, mermaidDiagrams])

  useLayoutEffect(() => {
    const pane = paneRef.current
    if (!pane) return
    if (activeId.current !== id) {
      previewScrolls.set(activeId.current, pane.scrollTop)
      activeId.current = id
    }
    pane.scrollTop = previewScrolls.get(id) ?? 0
  }, [id, html])

  useEffect(() => {
    if (articleRef.current) enhanceMermaid(articleRef.current)
  }, [html])

  useEffect(() => {
    if (!jump || jump.id !== id || rendered?.id !== id) return
    // Scope the lookup to this pane; it may mount after a cross-note click.
    const target = Array.from(articleRef.current?.querySelectorAll<HTMLElement>("[id]") ?? [])
      .find((element) => element.id === jump.slug)
    if (!target) return
    target.scrollIntoView({ block: "start" })
    setJump(null)
  }, [id, rendered, jump])

  return (
    <div
      className="preview-pane"
      key={localeEpoch}
      ref={paneRef}
      onScroll={(event) => previewScrolls.set(id, event.currentTarget.scrollTop)}
    >
      <article className="preview-article" ref={articleRef} dangerouslySetInnerHTML={{ __html: html }} onClick={(event) => {
        const href = event.target instanceof Element ? event.target.closest("a")?.getAttribute("href") : null
        if (!href) return
        event.preventDefault()
        void openLink(href, id).then((target) => setJump(target ?? null))
      }} />
    </div>
  )
}
