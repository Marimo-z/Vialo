export function safeDecode(value: string): string {
  try {
    return decodeURI(value)
  } catch {
    return value
  }
}

export function baseName(path: string): string {
  const trimmed = path.replace(/[\\/]+$/, "")
  const index = Math.max(trimmed.lastIndexOf("/"), trimmed.lastIndexOf("\\"))
  return trimmed.slice(index + 1)
}

export function parentDir(path: string): string {
  const trimmed = path.replace(/[\\/]+$/, "")
  const index = Math.max(trimmed.lastIndexOf("/"), trimmed.lastIndexOf("\\"))
  if (index <= 0) return trimmed
  return trimmed.slice(0, index)
}

export function noteTitle(path: string | null, untitled: string): string {
  if (!path) return untitled
  return baseName(path).replace(/\.markdown$/i, "").replace(/\.md$/i, "")
}

// Use the same key for direct comparisons and indexed workspace lookups.
export function pathKey(path: string): string {
  return path.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase()
}

export function samePath(a: string, b: string): boolean {
  return pathKey(a) === pathKey(b)
}

export function pathStartsWith(child: string, parent: string): boolean {
  const left = pathKey(child)
  const right = pathKey(parent)
  return left === right || left.startsWith(`${right}/`)
}

/** Workspace-relative, with portable separators. Never expose a sibling as a child. */
export function workspacePath(root: string | null, path?: string | null) {
  if (!root || !path || !pathStartsWith(path, root)) return null
  const prefix = root.replace(/\\/g, "/").replace(/\/+$/, "")
  return path.replace(/\\/g, "/").slice(prefix.length + 1) || "."
}

export function joinUnder(parent: string, relative: string): string | null {
  const separator = parent.includes("\\") ? "\\" : "/"
  const parts = parent.split(/[\\/]/).filter((part, index) => part !== "" || index === 0)
  for (const segment of relative.split(/[\\/]/)) {
    if (segment === "" || segment === ".") continue
    if (segment === "..") {
      if (parts.length <= 1) return null
      parts.pop()
      continue
    }
    parts.push(segment)
  }
  return parts.join(separator)
}

/** Strip markdown/link wrappers and normalize Windows path separators for native APIs. */
export function normalizeLocalPath(value: string): string {
  const raw = value.trim().replace(/^<|>$/g, "")
  let decoded = raw
  if (!/^file:/i.test(raw)) {
    try { decoded = decodeURIComponent(raw) } catch { decoded = safeDecode(raw) }
  }
  if (/^file:\/\//i.test(decoded)) {
    try {
      const href = decoded.replace(/^file:\/+/i, "file:///")
      decoded = decodeURIComponent(new URL(href).pathname)
      if (/^\/[a-zA-Z]:\//.test(decoded)) decoded = decoded.slice(1)
    } catch {
      decoded = decoded.replace(/^file:\/+/i, "")
    }
  }
  if (/^[a-zA-Z]:[\\/]/.test(decoded) || decoded.startsWith("\\\\")) {
    return decoded.replace(/\//g, "\\")
  }
  return decoded
}

export function resolveNoteUrl(noteDir: string, url: string): string | null {
  const decoded = normalizeLocalPath(url)
  if (!decoded || /^(https?:|data:|mailto:|asset:)/i.test(decoded)) return null
  if (/^[a-zA-Z]:[\\/]/.test(decoded) || decoded.startsWith("\\\\") || decoded.startsWith("/")) {
    return decoded
  }
  return joinUnder(noteDir, decoded)
}

/** Format a backend-relative image path for Markdown insertion. */
export function formatImageSrc(
  relative: string,
  notePath: string,
  options: { preferRelative: boolean; dotSlash: boolean },
): string {
  const normalized = relative.replace(/\\/g, "/").replace(/^\.\//, "")
  if (!options.preferRelative) {
    const absolute = joinUnder(parentDir(notePath), normalized)
    return (absolute ?? normalized).replace(/\\/g, "/")
  }
  if (options.dotSlash) return `./${normalized}`
  return normalized
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = ""
  const chunk = 0x8000
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk))
  }
  return btoa(binary)
}

export function extensionForMime(mime: string): string {
  switch (mime) {
    case "image/jpeg":
      return "jpg"
    case "image/gif":
      return "gif"
    case "image/webp":
      return "webp"
    case "image/bmp":
      return "bmp"
    default:
      return "png"
  }
}
