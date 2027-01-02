import { storePreference } from "../../shared/portable"
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react"
import { documents } from "../../shared/docs"
import { enhanceMermaid } from "./diagrams"
import { renderPreview } from "../export/markdown"
import { resolveDisplayImageSrc } from "../../shared/lib/imageSrc"
import { useWorkspace } from "../workspace/store"
import { openLink } from "../workspace/workspace"
import { usePreviewScroll } from "./usePreviewScroll"
import { t } from "../../shared/i18n"
import { editorBridge } from "./bridge"
import { IconTipButton } from "../../shared/ui/Tip"


async function rewriteImages(html: string, noteDir: string): Promise<string> {
  const tags = html.match(/<img\b[^>]*>/g) ?? []
  if (!tags.length) return html
  const sources = new Set(tags.map(tag => /\ssrc="([^"]*)"/.exec(tag)?.[1]).filter((s): s is string => !!s))
  const resolved = new Map(await Promise.all(Array.from(sources, async src => {
    const value = await resolveDisplayImageSrc(noteDir, src).catch(() => src)
    return [src, value] as const
  })))
  return html.replace(/<img\b[^>]*>/g, (tag) =>
    tag.replace(/\ssrc="([^"]*)"/, (_match, src: string) => ` src="${resolved.get(src) ?? src}"`),
  )
}

type HeadingJump = { id: string; slug: string }

export function PreviewPane({ id, noteDir, outlineJump }: { id: string; noteDir: string; outlineJump?: HeadingJump | null }) {
  const text = useSyncExternalStore(
    (listener) => documents.subscribe(listener),
    () => documents.get(id)?.text ?? "",
    () => "",
  )
  const localeEpoch = useWorkspace((state) => state.localeEpoch)
  const inlineMath = useWorkspace((state) => state.inlineMath)
  const blockMath = useWorkspace((state) => state.blockMath)
  const mermaidDiagrams = useWorkspace((state) => state.mermaidDiagrams)
  const [rendered, setRendered] = useState<{ id: string; html: string; text: string; headings: ReturnType<typeof renderPreview>["headings"] } | null>(null)
  const [jump, setJump] = useState<HeadingJump | null>(null)
  const [syncScroll, setSyncScroll] = useState(() => {
    try { return localStorage.getItem("vialo.previewScrollSync") === "true" } catch { return false }
  })
  const html = rendered?.id === id ? rendered.html : ""
  const headings = rendered?.id === id ? rendered.headings : []
  const markup = useMemo(() => ({ __html: html }), [html])
  const articleRef = useRef<HTMLElement>(null)
  const paneRef = useRef<HTMLDivElement>(null)
  const paused = usePreviewScroll(id, html, syncScroll, paneRef, articleRef)
  const [imageTheme, setImageTheme] = useState(() => document.documentElement.dataset.theme)
  const hasPictures = /<picture\b/i.test(text)
  useEffect(() => {
    if (!hasPictures) return
    const observer = new MutationObserver(() => setImageTheme(document.documentElement.dataset.theme))
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] })
    setImageTheme(document.documentElement.dataset.theme)
    return () => observer.disconnect()
  }, [hasPictures])

  useEffect(() => {
    let cancelled = false
    const timer = window.setTimeout(() => {
      const rendered = renderPreview(text, { inlineMath, blockMath, mermaidDiagrams })
      void rewriteImages(rendered.html, noteDir).then((next) => {
        if (!cancelled) setRendered({ id, html: next, text, headings: rendered.headings })
      })
    }, 150)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [id, text, noteDir, localeEpoch, inlineMath, blockMath, mermaidDiagrams, imageTheme])

  useEffect(() => {
    if (articleRef.current) enhanceMermaid(articleRef.current)
  }, [html])

  useEffect(() => {
    if (outlineJump) setJump(outlineJump)
  }, [outlineJump])

  useEffect(() => {
    if (!jump || jump.id !== id || rendered?.id !== id || rendered.text !== text) return
    // Scope the lookup to this pane; it may mount after a cross-note click.
    const target = Array.from(articleRef.current?.querySelectorAll<HTMLElement>("[id]") ?? [])
      .find((element) => element.id === jump.slug)
    if (!target) return
    paused.current = true
    target.scrollIntoView({ block: "start" })
    setJump(null)
  }, [id, rendered, jump, text])

  function setSync(on: boolean) {
    setSyncScroll(on)
    try { storePreference("vialo.previewScrollSync", String(on)) } catch { /* Preference is optional. */ }
  }

  return (
    <div
      className="preview-pane"
      tabIndex={0}
      ref={paneRef}
    >
      <div className="preview-tools">
        {headings.length ? <nav className="preview-nav" aria-label={t("insertToc")}>
          <details>
            <summary>{t("insertToc")}</summary>
            <div className="preview-nav-list">
              {headings.map((heading) => (
                <button key={`${heading.slug}-${heading.line}`} className={`level-${heading.level}`} type="button" onClick={() => {
                  setJump({ id, slug: heading.slug })
                  if (syncScroll) editorBridge.current?.scrollTo(heading.pos)
                  const details = articleRef.current?.parentElement?.querySelector(".preview-nav details")
                  if (details instanceof HTMLDetailsElement) details.open = false
                }}>{heading.text}</button>
              ))}
            </div>
          </details>
        </nav> : null}
        <IconTipButton className={`preview-sync-toggle${syncScroll ? " is-on" : ""}`} aria-pressed={syncScroll} tip={t("previewScrollSync")} onClick={() => setSync(!syncScroll)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7h10l-3-3m3 3-3 3M17 17H7l3 3m-3-3 3-3" /></svg></IconTipButton>
      </div>
      <article className="preview-article" ref={articleRef} dangerouslySetInnerHTML={markup} onErrorCapture={event => {
        const img = event.target
        if (!(img instanceof HTMLImageElement) || !img.dataset.imageFallback) return
        const path = img.dataset.imageFallback
        delete img.dataset.imageFallback
        void resolveDisplayImageSrc(noteDir, path).then(url => {
          if (img.isConnected) img.src = url
        })
      }} onClick={(event) => {
        const href = event.target instanceof Element ? event.target.closest("a")?.getAttribute("href") : null
        if (!href) return
        event.preventDefault()
        void openLink(href, id).then((target) => setJump(target ?? null))
      }} />
    </div>
  )
}
