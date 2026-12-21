import { useEffect } from "react"
import { create } from "zustand"
import { useWorkspace } from "./store"
import { t } from "../../shared/i18n"
import { api } from "../../shared/api"
import { pathStartsWith, samePath } from "../../shared/lib/paths"

type List = { paths: string[]; missing: string[]; error?: string }
const empty: List = { paths: [], missing: [] }
const useLists = create<Record<string, List>>(() => ({}))
let queue = Promise.resolve()

// Serialize reads and changes so rapid toggles never overwrite a later order.
export function updateFavorites(root: string, change?: (items: string[]) => string[]) {
  const task = queue.then(async () => {
    const key = "vialo.favorites." + root
    let result = await api.workspaceFavorites(root)
    let legacy: string | null = null
    try { legacy = localStorage.getItem(key) } catch { /* storage may be disabled */ }
    if (result.paths === null && legacy) {
      const items: unknown = JSON.parse(legacy)
      if (!Array.isArray(items)) throw Error("Invalid favorites")
      const valid = items.filter((p): p is string => typeof p === "string" && pathStartsWith(p, root))
      result = await api.workspaceFavorites(root, [...new Set(valid)])
    }
    if (legacy && result.paths !== null) {
      try { localStorage.removeItem(key) } catch { /* native storage is authoritative */ }
    }
    const paths = result.paths ?? []
    if (change) {
      const next = change(paths)
      if (next !== paths) result = await api.workspaceFavorites(root, next)
    }
    useLists.setState({ [root]: { paths: result.paths ?? [], missing: result.missing } })
  })
  queue = task.catch(error => {
    if (change && useWorkspace.getState().root === root) {
      const message = t("favoriteFailed")
      useWorkspace.getState().setToast(message)
      window.setTimeout(() => {
        if (useWorkspace.getState().toast === message) useWorkspace.getState().setToast(null)
      }, 3200)
    }
    useLists.setState({ [root]: { ...(useLists.getState()[root] ?? empty), error: String(error) } })
  })
  return queue
}

export function useFavorites(root: string | null) {
  const list = useLists(state => root ? state[root] : undefined)
  useEffect(() => {
    if (root && !useLists.getState()[root]) void updateFavorites(root)
  }, [root])
  return list ?? empty
}

export function toggleFavorite(root: string, path: string) {
  return updateFavorites(root, paths => paths.some(item => samePath(item, path))
    ? paths.filter(item => !samePath(item, path)) : [...paths, path])
}

export function retargetFavorites(root: string, path: string, next?: string) {
  return updateFavorites(root, paths => {
    if (!paths.some(item => pathStartsWith(item, path))) return paths
    return [...new Set(paths.flatMap(item => !pathStartsWith(item, path) ? [item]
      : next ? [next + item.slice(path.length)] : []))]
  })
}

export function reorderFavorites(paths: string[], from: string, to: string) {
  const start = paths.indexOf(from), end = paths.indexOf(to)
  if (start < 0 || end < 0 || start === end) return paths
  const result = paths.slice()
  result.splice(start, 1)
  result.splice(end, 0, from)
  return result
}
