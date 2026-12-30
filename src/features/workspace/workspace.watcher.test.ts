/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { api } from "../../shared/api"
import { useWorkspace } from "./store"
import { documents } from "../../shared/docs"
import { indexNotes, invalidateIndex } from "../knowledge/knowledge"
import { onFilesChanged, openBacklink, openTabFromNote } from "./workspace"

vi.mock("../../shared/api", async importOriginal => {
  const actual = await importOriginal<typeof import("../../shared/api")>()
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
  for (const tab of useWorkspace.getState().tabs) documents.remove(tab.id)
  invalidateIndex()
  vi.restoreAllMocks()
})

describe("workspace file watcher events", () => {
  const path = root + "/note.md"
  const original = { text: "first", lineEnding: "lf" as const }

  it("locates the first real backlink in an unsaved buffer without reading disk", async () => {
    vi.spyOn(api, "setTitle").mockResolvedValue(undefined)
    const read = vi.spyOn(api, "readNote")
    const id = openTabFromNote(path, original, false)
    const draft = "~~~\n[example](other.md)\n~~~\n\n[actual](other.md#details)"
    documents.setText(id, draft)
    await openBacklink(path, root + "/other.md")
    expect(read).not.toHaveBeenCalled()
    expect(documents.get(id)?.cursorHead).toBe(draft.lastIndexOf("other.md"))
    expect(documents.isDirty(id)).toBe(true)
  })

  it("reloads line-ending changes even with identical normalized text", async () => {
    const id = openTabFromNote(path, original, false)
    vi.spyOn(api, "readNote").mockResolvedValue({ ...original, lineEnding: "crlf" })
    await onFilesChanged([path])
    expect(documents.get(id)?.lineEnding).toBe("crlf")
    expect(documents.isDirty(id)).toBe(false)
  })

  it("ignores stale reads that complete after a newer disk revision", async () => {
    const id = openTabFromNote(path, original, false)
    let finish!: (value: typeof original) => void
    const pending = new Promise<typeof original>(resolve => { finish = resolve })
    const read = vi.spyOn(api, "readNote").mockReturnValueOnce(pending)
      .mockResolvedValueOnce({ ...original, text: "latest" })
    const first = onFilesChanged([path])
    await vi.waitFor(() => expect(read).toHaveBeenCalled())
    await onFilesChanged([path])
    finish({ ...original, text: "older" })
    await first
    expect(documents.get(id)?.text).toBe("latest")
  })

  it("keeps edits on duplicate events and recognizes a matching disk save", async () => {
    const id = openTabFromNote(path, original, false)
    documents.setText(id, "draft")
    vi.spyOn(api, "readNote").mockResolvedValueOnce(original)
      .mockResolvedValueOnce({ ...original, text: "draft" })
    await onFilesChanged([root])
    expect(documents.isDirty(id)).toBe(true)
    await onFilesChanged([path])
    expect(documents.isDirty(id)).toBe(false)
  })

  it("invalidates cached child links on a directory event", async () => {
    vi.mocked(api.listDir).mockResolvedValue([{ name: "note.md", path, isDir: false }])
    vi.spyOn(api, "readNote").mockResolvedValueOnce(original)
      .mockResolvedValueOnce({ ...original, text: "[new](new.md)" })
    expect((await indexNotes(root)).notes[0].targets).toEqual([])
    await onFilesChanged([root])
    expect((await indexNotes(root)).notes[0].targets).toEqual([root + "/new.md"])
  })

  it("refreshes instead of closing the workspace when macOS reports the root itself", async () => {
    vi.mocked(api.listDir).mockResolvedValueOnce([
      { name: "note.md", path: `${root}/note.md`, isDir: false },
    ])

    await onFilesChanged([root])

    expect(api.listDir).toHaveBeenCalledWith(root)
    expect(useWorkspace.getState().root).toBe(root)
    expect(useWorkspace.getState().toast).toBeNull()
  })

  it("keeps a pinned workspace and its open notes when a volume goes offline",async()=>{
    const id=openTabFromNote(path,original,false)
    useWorkspace.setState({spaces:[{id:"a",root,pinned:true,tabs:[],active:null}]})
    vi.mocked(api.listDir).mockRejectedValueOnce(new Error("missing-folder"))
    await onFilesChanged([root])
    expect(useWorkspace.getState().root).toBe(root)
    expect(documents.get(id)?.text).toBe("first")
  })

  it("still closes the workspace when the root is actually gone", async () => {
    vi.mocked(api.listDir).mockRejectedValueOnce(new Error("missing-folder"))

    await onFilesChanged([root])

    expect(useWorkspace.getState().root).toBeNull()
    expect(useWorkspace.getState().toast).toBeTruthy()
  })
})
