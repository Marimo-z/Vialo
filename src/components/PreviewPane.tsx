import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react"
import { documents } from "../docs"
import { enhanceMermaid } from "../editor/diagrams"
import { renderMarkdown } from "../export/markdown"
import { resolveDisplayImageSrc } from "../lib/imageSrc"
import { useWorkspace } from "../store"
import { openLink } from "../workspace"
import { parseOutline } from "../editor/outline"
import { t } from "../i18n"
import { editorBridge } from "../editor/bridge"
import { IconTipButton } from "./Tip"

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
  const [showTop, setShowTop] = useState(false)
  const [syncScroll, setSyncScroll] = useState(() => {
    try { return localStorage.getItem("vialo.previewScrollSync") === "true" } catch { return false }
  })
  const html = rendered?.id === id ? rendered.html : ""
  const headings = parseOutline(text).headings
  const cursorHead = useSyncExternalStore(
    (listener) => documents.subscribe(listener),
    () => documents.get(id)?.cursorHead ?? 0,
    () => 0,
  )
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

  useEffect(() => {
    if (!syncScroll || !html || !articleRef.current || !paneRef.current) return
    let heading = headings[0]
    for (const candidate of headings) {
      if (candidate.pos > cursorHead) break
      heading = candidate
    }
    if (!heading) return
    const target = Array.from(articleRef.current.querySelectorAll<HTMLElement>("[id]")).find((element) => element.id === heading!.slug)
    if (!target) return
    const pane = paneRef.current
    const paneRect = pane.getBoundingClientRect()
    const targetRect = target.getBoundingClientRect()
    pane.scrollTo({ top: pane.scrollTop + targetRect.top - paneRect.top - 24, behavior: "smooth" })
  }, [syncScroll, cursorHead, headings, html])

  function setSync(on: boolean) {
    setSyncScroll(on)
    try { localStorage.setItem("vialo.previewScrollSync", String(on)) } catch { /* Preference is optional. */ }
  }

  return (
    <div
      className="preview-pane"
      key={localeEpoch}
      ref={paneRef}
      onScroll={(event) => {
        previewScrolls.set(id, event.currentTarget.scrollTop)
        setShowTop(event.currentTarget.scrollTop > 320)
      }}
    >
      <div className="preview-tools">
        {headings.length ? <nav className="preview-nav" aria-label={t("insertToc")}>
          <details>
            <summary>{t("insertToc")}</summary>
            <div className="preview-nav-list">
              {headings.map((heading) => (
                <button key={`${heading.slug}-${heading.line}`} className={`level-${heading.level}`} type="button" onClick={() => {
                  const target = Array.from(articleRef.current?.querySelectorAll<HTMLElement>("[id]") ?? []).find((element) => element.id === heading.slug)
                  target?.scrollIntoView({ block: "start", behavior: "smooth" })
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
      {showTop ? <button className="preview-top" type="button" aria-label={t("backToTop")} onClick={() => paneRef.current?.scrollTo({ top: 0, behavior: "smooth" })}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5m-6 6 6-6 6 6" /></svg></button> : null}
      <article className="preview-article" ref={articleRef} dangerouslySetInnerHTML={{ __html: html }} onClick={(event) => {
        const href = event.target instanceof Element ? event.target.closest("a")?.getAttribute("href") : null
        if (!href) return
        event.preventDefault()
        void openLink(href, id).then((target) => setJump(target ?? null))
      }} />
    </div>
  )
}
