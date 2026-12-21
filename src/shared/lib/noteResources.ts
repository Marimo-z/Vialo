import { parser } from "@lezer/markdown"
import { normalizeReference, unescapeAll } from "markdown-it/lib/common/utils.mjs"
import { readFrontMatter } from "../../features/editor/frontmatter"

/** UTF-16 offsets into the exact note/HTML snapshot sent to the native writer. */
export type ImageEdit = { from: number; to: number; source: string }

export function decodeHtmlAttribute(raw: string) {
  return raw.replace(/&(?:#\d+|#x[\da-f]+|[a-z][\da-z]+);/gi, (entity) => unescapeAll(entity))
}

/** Split before decoding: %23 and %3F can be part of the actual filename. */
export function localImageTarget(url: string, relativeOnly: boolean) {
  if (!url || url.startsWith("//") || /^(?:https?:|data:|blob:|asset:)/i.test(url)) return null
  const suffix = /[?#].*$/.exec(url)?.[0] ?? ""
  const path = url.slice(0, url.length - suffix.length)
  let source: string
  try { source = decodeURIComponent(path) } catch { source = path }
  if (!source) return null
  if (!relativeOnly && /^file:\/\//i.test(path)) {
    try {
      const file = new URL(path)
      source = decodeURIComponent(file.pathname)
      if (file.hostname) source = `//${file.hostname}${source}`
      else if (/^\/[a-z]:\//i.test(source)) source = source.slice(1)
    } catch { return null }
  }
  const drive = /^[a-z]:[\\/]/i.test(source)
  if ((!drive && /^[a-z][a-z\d+.-]*:/i.test(source)) || (relativeOnly && (drive || /^[\\/]/.test(source)))) return null
  return { source: source.replace(/\\/g, "/"), suffix }
}

// Inspect complete tags/attributes, not text resembling src inside alt, comments or code.
function* htmlImages(html: string, at: number) {
  const tags = /<!--[\s\S]*?(?:-->|$)|<(script|style|textarea|pre)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)|<[a-z][\w:-]*(?:[^"'<>]|"[^"]*"|'[^']*')*>/gi
  for (const match of html.matchAll(tags)) {
    const tag = match[0]
    if (!/^<img(?=[\s/>])/i.test(tag)) continue
    const start = at + match.index!
    let srcFrom = 0, srcTo = 0, safe = true
    const attrs: Record<string, string> = {}
    for (const attr of tag.matchAll(/\s+([^\s"'=<>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g)) {
      const key = attr[1].toLowerCase(), value = attr[2] ?? attr[3] ?? attr[4] ?? ""
      if (key === "src" && value && !srcTo) {
        srcTo = start + attr.index! + attr[0].length - (attr[4] === undefined ? 1 : 0)
        srcFrom = srcTo - value.length
      } else if (["alt", "title"].includes(key) || (["width", "height"].includes(key) && /^\d+$/.test(value))) {
        attrs[key] = decodeHtmlAttribute(value)
      } else if (!["align", "loading", "class"].includes(key)) safe = false
    }
    if (srcTo) yield { start, end: start + tag.length, srcFrom, srcTo, attrs, safe }
  }
}

/** Keep slots as HTML so they survive both inline Markdown and raw HTML
 * containers. The shared sanitizer runs before restoring escaped attributes. */
export function markdownForImageExport(text: string) {
  const slots = new Map<string, { src: string; attrs: Record<string, string> }>()
  if (!/<img[\s/>]/i.test(text)) return { markdown: text, slots }
  const prefix = `vialo-image-${crypto.randomUUID()}-`
  const start = readFrontMatter(text)?.to ?? 0, body = text.slice(start)
  let result = "", pos = 0
  parser.parse(body).iterate({ enter(node) {
    if (node.name !== "HTMLBlock" && node.name !== "HTMLTag") return
    for (const image of htmlImages(body.slice(node.from, node.to), start + node.from)) {
      if (!image.safe) continue
      const src = decodeHtmlAttribute(text.slice(image.srcFrom, image.srcTo)).trim()
      if (/[\u0000-\u001f]/.test(src) || (!localImageTarget(src, false) &&
          !/^(?:https?:\/\/|\/\/|data:image\/(?:gif|png|jpe?g|webp);base64,)/i.test(src))) continue
      const key = `${prefix}${slots.size}`
      slots.set(key, { src, attrs: image.attrs })
      result += text.slice(pos, image.start) + `<img src="${key}" alt="">`
      pos = image.end
    }
  } })
  return { markdown: result + text.slice(pos), slots }
}

export function noteImageEdits(text: string): ImageEdit[] {
  const edits: ImageEdit[] = []
  const labels = new Set<string>()
  const definitions = new Map<string, { from: number; to: number }>()
  const start = readFrontMatter(text)?.to ?? 0
  function add(from: number, to: number, html = false) {
    if (!html && text[from] === "<" && text[to - 1] === ">") { from++; to-- }
    const raw = text.slice(from, to)
    let pathEnd = raw.length
    // A numeric character reference contains '#' even when it encodes a space.
    for (const match of raw.matchAll(/&(?:#\d+|#x[\da-f]+|[a-z][\da-z]+);|[?#]/gi)) {
      if (/^[?#]$/.test(decodeHtmlAttribute(match[0]))) { pathEnd = match.index!; break }
    }
    const rawPath = raw.slice(0, pathEnd)
    const target = localImageTarget(html ? decodeHtmlAttribute(rawPath) : unescapeAll(rawPath), true)
    if (target) edits.push({ from, to: from + pathEnd, source: target.source })
  }
  const body = text.slice(start)
  parser.parse(body).iterate({ enter(ref) {
    const node = ref.node
    if (node.name === "HTMLBlock" || node.name === "HTMLTag") {
      for (const { srcFrom, srcTo } of htmlImages(body.slice(node.from, node.to), start + node.from)) add(srcFrom, srcTo, true)
    } else if (node.name === "LinkReference") {
      const label = node.getChild("LinkLabel"), url = node.getChild("URL")
      if (label && url) {
        const key = normalizeReference(body.slice(label.from + 1, label.to - 1))
        if (!definitions.has(key)) definitions.set(key, { from: start + url.from, to: start + url.to })
      }
    } else if (node.name === "Image") {
      const url = node.getChild("URL")
      if (url) add(start + url.from, start + url.to)
      else {
        const marks = node.getChildren("LinkMark"), label = node.getChild("LinkLabel")
        if (marks.length >= 2 && !marks.some((mark) => body[mark.from] === "(")) {
          const full = label && body.slice(label.from + 1, label.to - 1)
          labels.add(normalizeReference(full || body.slice(marks[0].to, marks[1].from)))
        }
      }
    }
  } })
  for (const label of labels) {
    const def = definitions.get(label)
    if (def) add(def.from, def.to)
  }
  return edits.sort((a, b) => a.from - b.from)
}

/** Reparse an in-flight edit and only relocate destinations that were actually copied. */
export function relocateImages(text: string, edits: ImageEdit[], names: ReadonlyMap<string, string>) {
  let result = "", pos = 0
  for (const edit of edits) {
    const name = names.get(edit.source)
    if (!name) continue
    result += text.slice(pos, edit.from) + name
    pos = edit.to
  }
  return result + text.slice(pos)
}
