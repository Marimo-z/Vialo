import { isImage } from "../../shared/textFiles"
import { parser } from "@lezer/markdown"
import { api } from "../../shared/api"
import { documents } from "../../shared/docs"
import { readFrontMatter, splitTags } from "../editor/frontmatter"
import { noteTitle, parentDir, pathStartsWith, resolveNoteUrl, samePath } from "../../shared/lib/paths"
import { useWorkspace } from "../workspace/store"

export function relativeUrl(source: string, target: string) {
  const from = parentDir(source).split(/[\\/]/)
  const to = target.split(/[\\/]/)
  while (from.length && to.length && from[0] === to[0]) { from.shift(); to.shift() }
  return "../".repeat(from.length) + to.map(part => encodeURIComponent(part).replace(/[()]/g, c => c === "(" ? "%28" : "%29")).join("/")
}

export function markdownLink(source: string, target: string) {
  return "[" + noteTitle(target,"").replace(/[[\]\\]/g, "\\$&") + "](" + relativeUrl(source,target) + ")"
}

// Use Markdown syntax nodes so examples in fences and inline code stay untouched.
export function references(text: string, source: string) {
  const links: { from: number; to: number; target: string }[] = []
  parser.parse(text).iterate({enter(node) {
    if (node.name !== "URL" || !["Link","LinkReference","Image"].includes(node.node.parent?.name ?? "")) return
    const raw = text.slice(node.from,node.to)
    const url = raw.replace(/^<|>$/g,"").split(/[?#]/)[0]
    if (!url || /^(?:[a-z]+:|[/\\])/i.test(url)) return
    const target = resolveNoteUrl(parentDir(source),url)
    const from = node.from + Number(raw.startsWith("<"))
    if (target) links.push({from,to:from+url.length,target})
  }})
  return links
}

export function movedPath(path: string, old: string, next: string) {
  return pathStartsWith(path, old) ? next + path.slice(old.length) : path
}

export function needsRewrite(source: string, target: string, old: string, next: string) {
  const movedSource = movedPath(source, old, next)
  const movedTarget = movedPath(target, old, next)
  return (source !== movedSource || target !== movedTarget) &&
    relativeUrl(source, target) !== relativeUrl(movedSource, movedTarget)
}

export function updatedLinks(text: string, source: string, old: string, next: string) {
  const destination = movedPath(source, old, next)
  for (const link of references(text, source).reverse()) {
    if (!needsRewrite(source, link.target, old, next)) continue
    const url = relativeUrl(destination, movedPath(link.target, old, next))
    const prefix = text.startsWith("./", link.from) && !url.startsWith("../") ? "./" : ""
    text = text.slice(0, link.from) + prefix + url + text.slice(link.to)
  }
  return text
}

export function liveNote(path: string) {
  const tab = useWorkspace.getState().tabs.find(t => t.path && samePath(path,t.path))
  return tab && documents.get(tab.id)
}

export async function collectMarkdownFiles(rootPath: string, includeText = false, includeImages = false, cancelled = () => false) {
  const notes: { name: string; path: string }[] = []
  const skip = new Set([".git", "node_modules", "target", "dist", ".vialo", ".trash"])
  const visited = new Set<string>()
  async function walk(dir: string) {
    if (cancelled() || visited.has(dir)) return
    visited.add(dir)
    for (const entry of await api.listDir(dir)) {
      if (cancelled()) return
      if (entry.isDir) {
        if (!skip.has(entry.name) && !entry.name.startsWith(".")) await walk(entry.path)
      } else if (/\.(md|markdown)$/i.test(entry.name) || (includeImages && isImage(entry.name)) || (includeText && /\.txt$/i.test(entry.name))) notes.push({ name: entry.name, path: entry.path })
    }
  }
  await walk(rootPath)
  return notes.sort((a,b) => a.name.localeCompare(b.name))
}

export type Snippet = { before: string; label: string; after: string }
export type IndexedNote = {path:string; title:string; tags:string[]; targets:string[]; snippets: Map<string, Snippet>}
const cache = new Map<string, IndexedNote>()
let indexRevision = 0
export function invalidateIndex(paths?: string[]) {
  indexRevision++
  if (!paths) cache.clear()
  else for (const key of cache.keys()) {
    if (paths.some(path => pathStartsWith(key, path))) cache.delete(key)
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event("vialo-index"))
}
export async function indexNotes(root: string, cancelled = () => false) {
  const notes: IndexedNote[] = [], skipped: string[] = []
  const files = await collectMarkdownFiles(root, false, false, cancelled)
  for (const {path} of files) {
    if (cancelled()) break
    try {
      const live = liveNote(path)
      let item = cache.get(path)
      if (!item || live) {
        const revision = indexRevision
        const text = live?.text ?? (await api.readNote(path)).text
        const meta = readFrontMatter(text)
        const links = references(text, path)
        const snippets = new Map<string, Snippet>()
        for (const link of links) {
          if (snippets.has(link.target)) continue
          const start = Math.max(0, link.from - 80)
          const before = text.slice(start, link.from).split("\n").pop() ?? ""
          const after = text.slice(link.from, link.from + 100).split("\n")[0]
          const label = /\[([^\]]+)\]\(<?$/.exec(before)
          const end = after.indexOf(")")
          const plain = (chunk: string) => chunk.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
          snippets.set(link.target, label && end >= 0 ? {
            before: plain(before.slice(0, label.index)).trimStart(),
            label: label[1],
            after: plain(after.slice(end + 1)).trimEnd(),
          } : { before: plain(before + after).trim(), label: "", after: "" })
        }
        item = { path, title: meta?.title || noteTitle(path, ""), tags: splitTags(meta?.tags ?? ""),
          targets: links.map(link => link.target), snippets }
        if (!live && revision === indexRevision) cache.set(path,item)
      }
      notes.push(item)
    } catch { skipped.push(path) }
  }
  return {notes, skipped}
}
