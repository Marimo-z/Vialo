import { useEffect, useState, useSyncExternalStore } from "react"
import { documents } from "../docs"
import { renderMarkdown } from "../export/markdown"
import { resolveDisplayImageSrc } from "../lib/imageSrc"
import { useWorkspace } from "../store"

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
  const [html, setHtml] = useState("")

  useEffect(() => {
    let cancelled = false
    const timer = window.setTimeout(() => {
      const rendered = renderMarkdown(text)
      void rewriteImages(rendered, noteDir).then((next) => {
        if (!cancelled) setHtml(next)
      })
    }, 150)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [text, noteDir, localeEpoch])

  return (
    <div className="preview-pane" key={localeEpoch}>
      <article className="preview-article" dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  )
}
