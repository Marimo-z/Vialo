/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { api } from "./api"
import { useWorkspace } from "./store"
import { onFilesChanged } from "./workspace"

vi.mock("./api", async importOriginal => {
  const actual = await importOriginal<typeof import("./api")>()
  return {
    ...actual,
    api: {
      ...actual.api,
      checkpointDraft: vi.fn(async () => {}),
      listDir: vi.fn(async () => []),
      saveSession: vi.fn(async () => {}),
    },
  }
})

const root = "/Users/marimo/Documents/notes"
const initialState = useWorkspace.getState()

beforeEach(() => {
  useWorkspace.setState({ ...initialState, root, locale: "en", toast: null })
  vi.clearAllMocks()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe("workspace file watcher events", () => {
  it("refreshes instead of closing the workspace when macOS reports the root itself", async () => {
    vi.mocked(api.listDir).mockResolvedValueOnce([
      { name: "note.md", path: `${root}/note.md`, isDir: false },
    ])

    await onFilesChanged([root])

    expect(api.listDir).toHaveBeenCalledWith(root)
    expect(useWorkspace.getState().root).toBe(root)
    expect(useWorkspace.getState().toast).toBeNull()
  })

  it("still closes the workspace when the root is actually gone", async () => {
    vi.mocked(api.listDir).mockRejectedValueOnce(new Error("missing-folder"))

    await onFilesChanged([root])

    expect(useWorkspace.getState().root).toBeNull()
    expect(useWorkspace.getState().toast).toBeTruthy()
  })
})
