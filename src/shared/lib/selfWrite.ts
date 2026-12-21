/** Track paths we just wrote so fs-changed echoes can be ignored briefly. */

export type SelfWriteGuard = {
  remember: (path: string) => void
  prune: () => void
  isOwn: (path: string) => boolean
  /** Drop expired entries, then keep only paths we did not write. */
  filterExternal: (paths: string[]) => string[]
}

function normalize(path: string): string {
  return path.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase()
}

export function createSelfWriteGuard(ttlMs = 2000, now: () => number = Date.now): SelfWriteGuard {
  const until = new Map<string, number>()

  const prune = () => {
    const t = now()
    for (const [path, expires] of until) {
      if (expires <= t) until.delete(path)
    }
  }

  const isOwn = (path: string) => {
    const key = normalize(path)
    const expires = until.get(key)
    if (!expires) return false
    if (now() > expires) {
      until.delete(key)
      return false
    }
    return true
  }

  return {
    remember(path) {
      until.set(normalize(path), now() + ttlMs)
    },
    prune,
    isOwn,
    filterExternal(paths) {
      prune()
      return paths.filter((path) => !isOwn(path))
    },
  }
}

export const selfWrites = createSelfWriteGuard()
