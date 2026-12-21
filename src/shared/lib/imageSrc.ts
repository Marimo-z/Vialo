import { api } from "../api"
import { normalizeLocalPath, resolveNoteUrl } from "./paths"

const remote = /^(https?:|data:|asset:|blob:)/i
const exposed = new Map<string, Promise<string>>()
const display = new Map<string, Promise<string>>()

function canExpose(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window
}

function assetUrl(path: string): string {
  return api.imageSrc(normalizeLocalPath(path))
}

/** Ensure a local image path is readable by the webview asset protocol. */
export async function exposeLocalImage(path: string): Promise<string> {
  const native = normalizeLocalPath(path)
  const cached = exposed.get(native)
  if (cached) return cached
  const pending = api
    .exposeImage(native)
    .then((canonical) => {
      const key = normalizeLocalPath(canonical)
      if (key !== native) exposed.set(key, Promise.resolve(key))
      return key
    })
    .catch((error) => {
      exposed.delete(native)
      throw error
    })
  exposed.set(native, pending)
  return pending
}

/**
 * Resolve a markdown/HTML image source to a URL the webview can load.
 * Relative paths resolve under `noteDir`; absolute/`file://` paths are exposed first.
 */
export async function resolveDisplayImageSrc(noteDir: string, src: string): Promise<string> {
  const trimmed = src.trim()
  if (!trimmed) return trimmed
  if (remote.test(trimmed) && !/^file:/i.test(trimmed)) return trimmed

  const absolute = noteDir ? resolveNoteUrl(noteDir, trimmed) : normalizeLocalPath(trimmed)
  if (!absolute || remote.test(absolute)) return trimmed

  const cacheKey = `${noteDir}\0${absolute}`
  const cached = display.get(cacheKey)
  if (cached) return cached

  const pending = (async () => {
    if (canExpose()) {
      try {
        const exposedPath = await exposeLocalImage(absolute)
        return assetUrl(exposedPath)
      } catch {
        /* The file may already be inside an allowed folder. */
      }
    }
    try {
      return assetUrl(absolute)
    } catch {
      return trimmed
    }
  })()

  display.set(cacheKey, pending)
  pending.catch(() => {
    display.delete(cacheKey)
  })
  return pending
}

/** Sync best-effort conversion used while async exposure is in flight. */
export function syncImageSrc(noteDir: string, src: string): string {
  const trimmed = src.trim()
  if (!trimmed) return trimmed
  if (remote.test(trimmed) && !/^file:/i.test(trimmed)) return trimmed
  const absolute = noteDir ? resolveNoteUrl(noteDir, trimmed) : normalizeLocalPath(trimmed)
  if (!absolute || remote.test(absolute)) return trimmed
  try {
    return assetUrl(absolute)
  } catch {
    return trimmed
  }
}
