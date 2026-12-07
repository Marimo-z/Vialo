import { useSyncExternalStore } from "react"
import { documents } from "../docs"
import { renderMarkdown } from "../export/markdown"
import { resolveNoteUrl } from "../lib/paths"
import { api } from "../api"
import { useWorkspace } from "../store"

function rewriteImages(html: string, noteDir: string): string {
  return html.replace(/<img\b[^>]*>/g, (tag) =>
    tag.replace(/\ssrc="([^"]*)"/, (_match, src: string) => {
      if (/^(https?:|data:|asset:)/i.test(src)) return ` src="${src}"`
      const absolute = noteDir ? resolveNoteUrl(noteDir, src) : null
      if (!absolute) return ` src="${src}"`
      try {
        return ` src="${api.imageSrc(absolute)}"`
      } catch {
        return ` src="${src}"`
      }
    }),
  )
}

export function PreviewPane({ id, noteDir }: { id: string; noteDir: string }) {
  const text = useSyncExternalStore(
    (listener) => documents.subscribe(listener),
    () => documents.get(id)?.text ?? "",
    () => "",
  )
  const localeEpoch = useWorkspace((state) => state.localeEpoch)
  const html = rewriteImages(renderMarkdown(text), noteDir)

  return (
    <div className="preview-pane" key={localeEpoch}>
      <article className="preview-article" dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  )
}
