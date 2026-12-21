/** @vitest-environment jsdom */
import { afterEach, expect, it, vi } from "vitest"
import { api } from "../../shared/api"
import { reorderFavorites, retargetFavorites, toggleFavorite, updateFavorites } from "./favorites"

const root = "C:/notes"
const key = "vialo.favorites." + root
const a = root + "/sub/a.md"
const b = root + "/b.md"

afterEach(() => { localStorage.clear(); vi.restoreAllMocks() })

it("retains legacy favorites after a failed migration, then migrates once and serializes changes", async () => {
  localStorage.setItem(key, JSON.stringify([a, a]))
  let saved: string[] | null = null
  const write = vi.spyOn(api, "workspaceFavorites").mockImplementation(async (_root, paths) => {
    if (paths) saved = paths
    return { paths: saved, missing: [] }
  })
  write.mockResolvedValueOnce({ paths: null, missing: [] }).mockRejectedValueOnce(Error("disk"))
  await updateFavorites(root)
  expect(localStorage.getItem(key)).toBeTruthy()
  await updateFavorites(root)
  expect(localStorage.getItem(key)).toBeNull()
  expect(saved).toEqual([a])
  await Promise.all([toggleFavorite(root,b), toggleFavorite(root,root + "/test.md")])
  expect(saved).toEqual([a,b,root + "/test.md"])
  await retargetFavorites(root, root + "/sub", root + "/new")
  expect(saved).toEqual([root + "/new/a.md",b,root + "/test.md"])
  await retargetFavorites(root, root + "/new")
  expect(saved).toEqual([b,root + "/test.md"])
})

it("reorders in both directions and ignores stale drag targets", () => {
  expect(reorderFavorites([a,b],a,b)).toEqual([b,a])
  expect(reorderFavorites([a,b],b,a)).toEqual([b,a])
  expect(reorderFavorites([a,b],a,"gone")).toEqual([a,b])
})
