/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { editorBridge } from "../editor/bridge"
import { navigate, trackNavigation } from "./navigation"
import { api } from "../../shared/api"
import { documents } from "../../shared/docs"
import { useWorkspace } from "./store"
import { jumpLine } from "./workspaceKeys"
import { moveEntry, activateTab, showRoot, openExternalPath, deleteEntry, changeEncoding, onFilesChanged, openDroppedItems, renameEntry, closeTab, reopenClosed, closeAllTabs, newUntitled, openTabFromNote, prepareToQuit, saveActive, startWorkspace } from "./workspace"

vi.mock("../../shared/api", async importOriginal => {
  const actual = await importOriginal<typeof import("../../shared/api")>()
  return { ...actual, api: { ...actual.api,
    setTitle: vi.fn(async () => {}), writeNote: vi.fn(async () => {}),
    checkpointDraft: vi.fn(async () => {}), recoverDrafts: vi.fn(async () => []),
    activateSpace: vi.fn(async () => {}),
    listDir: vi.fn(async () => []), saveNoteAs: vi.fn(), saveSession: vi.fn(async () => {}),
    onOpenFiles: vi.fn(async () => () => {}), takePendingOpenFiles: vi.fn(async () => []),
  } }
})

const initialState = useWorkspace.getState()
let cleanup: (() => void) | undefined
beforeEach(() => {
  useWorkspace.setState(initialState)
  vi.clearAllMocks()
})
afterEach(() => {
  cleanup?.()
  cleanup = undefined
  for (const { id } of useWorkspace.getState().tabs) documents.remove(id)
  vi.restoreAllMocks()
})

function named() {
  return openTabFromNote("C:\\notes\\readme.md", { text: "第一稿", lineEnding: "lf" })
}

it("tracks open tabs in both directions and restores the reading offset", () => {
  const first = named()
  const second = openTabFromNote("second.md", { text: "second", lineEnding: "lf" }, false)
  const old = editorBridge.current
  const scrollToDocument = vi.fn()
  let id = first
  editorBridge.current = {
    getDocument: () => ({ id, generation: 0 }),
    getViewState: () => ({ cursor: 2, scrollTop: id === first ? 400 : 200 }),
    scrollToDocument,
  } as unknown as typeof old
  const stop = trackNavigation()
  try {
    useWorkspace.getState().setActive(second)
    id = second
    navigate(true)
    expect(scrollToDocument).toHaveBeenCalledWith(first, 2, 400)
    id = first
    navigate(false)
    expect(scrollToDocument).toHaveBeenCalledWith(second, 2, 200)
  } finally {
    stop()
    editorBridge.current = old
  }
})

async function choose(action: string, value = "") {
  await vi.waitFor(() => expect(useWorkspace.getState().dialog?.actions.some(a => a.id === action)).toBe(true))
  const dialog = useWorkspace.getState().dialog!
  useWorkspace.getState().setDialog(null)
  dialog.resolve({ action, value })
}

it("keeps incompatible GBK edits recoverable and offers a separate UTF-8 copy", async () => {
  const path = "C:/notes/会议.txt"
  const id = openTabFromNote(path, { text: "原文", encoding: "gbk", lineEnding: "crlf" })
  documents.setText(id, "确认 ✅")
  vi.mocked(api.writeNote).mockRejectedValueOnce("gbk-unrepresentable")
  vi.mocked(api.saveNoteAs).mockResolvedValueOnce(null)
  const pending = saveActive()
  await choose("as")
  await pending
  expect(api.checkpointDraft).toHaveBeenCalledWith(id, {
    sourcePath: path, text: "确认 ✅", encoding: "gbk", lineEnding: "crlf",
  })
  expect(api.saveNoteAs).toHaveBeenCalledWith(expect.objectContaining({
    suggestedName: "会议-UTF8.txt", text: "确认 ✅", images: [],
  }))
  expect(documents.isDirty(id)).toBe(true)
  expect(documents.get(id)?.savedText).toBe("原文")
  documents.setText(id, "确认")
  await saveActive()
  expect(documents.isDirty(id)).toBe(false)
})

it("previews a different decoding without writing or discarding edits", async () => {
  const id = named()
  const read = vi.spyOn(api, "readNote").mockResolvedValue({ text: "日本語", encoding: "shift_jis", lineEnding: "lf" })
  documents.setText(id, "保留修改")
  await changeEncoding("shift_jis", true)
  expect(read).not.toHaveBeenCalled()
  expect(documents.get(id)?.text).toBe("保留修改")
  documents.setText(id, "第一稿")
  const pending = changeEncoding("shift_jis", true)
  await choose("ok")
  await pending
  expect(documents.get(id)?.text).toBe("日本語")
  expect(api.writeNote).not.toHaveBeenCalled()
})

it("converts an unchanged note only on confirmation and preserves the encoding on failure", async () => {
  const id = openTabFromNote("test.txt", { text: "日本語", lineEnding: "lf", encoding: "shift_jis" })
  vi.mocked(api.writeNote).mockRejectedValueOnce("gbk-unrepresentable")
  const attempt = changeEncoding("windows-1252", false)
  await choose("ok")
  await attempt
  expect(useWorkspace.getState().tabs[0].encoding).toBe("shift_jis")
  expect(documents.get(id)?.text).toBe("日本語")
  const pending = changeEncoding("utf8", false)
  await choose("ok")
  await pending
  expect(api.writeNote).toHaveBeenLastCalledWith("test.txt", "日本語", "lf", "日本語", false, true, "utf8", "shift_jis")
  expect(useWorkspace.getState().tabs[0].encoding).toBe("utf8")
})

it("keeps unsaved children as drafts after removing a folder", async () => {
  const id = named()
  documents.setText(id, "draft")
  openTabFromNote("C:/notes/clean.txt", { text: "", lineEnding: "lf" })
  vi.spyOn(api, "deletePath").mockResolvedValue(undefined)
  const run = deleteEntry("C:/notes")
  await choose("delete")
  await run
  expect(useWorkspace.getState().tabs).toMatchObject([{ id, path: null, recoveredFrom: "C:\\notes\\readme.md" }])
  expect(documents.get(id)?.text).toBe("draft")
  expect(documents.isDirty(id)).toBe(true)
})

describe("closing and reopening documents", () => {
  it("never writes a named note before confirmation and cancels without losing edits", async () => {
    const id = named()
    documents.setText(id, "未保存")
    const quit = prepareToQuit()
    await choose("cancel")
    expect(await quit).toBe(false)
    expect(api.writeNote).not.toHaveBeenCalled()
    expect(documents.isDirty(id)).toBe(true)
  })

  it("discards only the versions listed in the confirmation", async () => {
    const id = named()
    documents.setText(id, "原修改")
    const quit = prepareToQuit()
    await vi.waitFor(() => expect(useWorkspace.getState().dialog?.body).toContain("readme.md"))
    documents.setText(id, "新修改")
    await choose("discard")
    await choose("cancel")
    expect(await quit).toBe(false)
    expect(api.writeNote).not.toHaveBeenCalled()
    expect(documents.get(id)?.text).toBe("新修改")
  })

  it("keeps the window open if Save As is cancelled during Save all", async () => {
    const id = named()
    documents.setText(id, "修改")
    newUntitled()
    const draft = useWorkspace.getState().activeId!
    documents.setText(draft, "待保存")
    vi.mocked(api.saveNoteAs).mockResolvedValueOnce(null)
    const quit = prepareToQuit()
    await choose("save")
    expect(await quit).toBe(false)
    expect(documents.isDirty(draft)).toBe(true)
    expect(useWorkspace.getState().tabs).toHaveLength(2)
  })

  it("stops closing the remaining tabs after cancel", async () => {
    documents.setText(named(), "修改")
    newUntitled()
    const closing = closeAllTabs()
    await choose("cancel")
    await closing
    expect(useWorkspace.getState().tabs).toHaveLength(2)
  })

  it("waits for the running save, then writes edits made while it was in flight", async () => {
    const id = named()
    documents.setText(id, "第二稿")
    let finish!: () => void
    vi.mocked(api.writeNote).mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    const first = saveActive()
    await vi.waitFor(() => expect(finish).toBeTypeOf("function"))
    documents.setText(id, "第一稿") // Undo to the old baseline while the second draft is writing.
    const quit = prepareToQuit()
    finish()
    await first
    await choose("save")
    expect(await quit).toBe(true)
    expect(vi.mocked(api.writeNote).mock.calls.map(call => call[1])).toEqual(["第二稿", "第一稿"])
    expect(documents.isDirty(id)).toBe(false)
  })

  it("keeps all text when a named note cannot be saved and the user stays", async () => {
    const id = named()
    documents.setText(id, "保留这段")
    vi.mocked(api.writeNote).mockRejectedValueOnce(new Error("Access denied"))
    const quit = prepareToQuit()
    await choose("save")
    await choose("cancel")
    expect(await quit).toBe(false)
    expect(documents.get(id)?.text).toBe("保留这段")
    expect(documents.isDirty(id)).toBe(true)
  })

  it("can save a failed note to a different file without losing the text", async () => {
    const id = named()
    documents.setText(id, "另存此版本")
    vi.mocked(api.writeNote).mockRejectedValueOnce(new Error("disk full"))
    vi.mocked(api.saveNoteAs).mockResolvedValueOnce({
      path: "D:\\backup\\copy.md", root: "D:\\backup", rootChanged: true,
      imagePaths: [],
    })
    const quit = prepareToQuit()
    await choose("save")
    await choose("as")
    expect(await quit).toBe(true)
    expect(vi.mocked(api.saveNoteAs).mock.calls[0][0].text).toBe("另存此版本")
    expect(documents.isDirty(id)).toBe(false)
    expect(useWorkspace.getState().tabs[0].path).toBe("D:\\backup\\copy.md")
  })

  it("writes a line-ending-only change", async () => {
    const id = named()
    documents.setLineEnding(id, "crlf")
    await saveActive()
    expect(api.writeNote).toHaveBeenCalledWith("C:\\notes\\readme.md", "第一稿", "crlf", "第一稿", false)
    expect(documents.isDirty(id)).toBe(false)
  })

  it("checkpoints untitled text with auto-save off and refuses to quit if the backup fails", async () => {
    newUntitled()
    const id = useWorkspace.getState().activeId!
    documents.setText(id, "未命名草稿")
    const quit = prepareToQuit()
    vi.mocked(api.checkpointDraft).mockRejectedValueOnce(new Error("disk full"))
    await choose("keep")
    expect(await quit).toBe(false)
    expect(api.checkpointDraft).toHaveBeenCalledWith(id, expect.objectContaining({ text: "未命名草稿" }))
    expect(api.writeNote).not.toHaveBeenCalled()
    expect(documents.isDirty(id)).toBe(true)
  })

  it("opens a recovered note as an unsaved copy, never silently overwriting the original", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
    vi.spyOn(api, "loadSettings").mockResolvedValue({
      ...initialState, openTabs: [], lastRoot: null,
    } as unknown as Awaited<ReturnType<typeof api.loadSettings>>)
    vi.spyOn(api, "onFilesChanged").mockResolvedValue(() => {})
    const listener = vi.spyOn(api, "onCloseRequested").mockResolvedValue(() => {})
    vi.spyOn(api, "readCustomTheme").mockResolvedValue("")
    vi.mocked(api.recoverDrafts).mockResolvedValueOnce([
      { id: "note-recover", sourcePath: "C:\\notes\\readme.md", text: "恢复内容", lineEnding: "crlf" },
    ])
    cleanup = startWorkspace()
    await vi.waitFor(() => expect(useWorkspace.getState().ready).toBe(true))
    const tab = useWorkspace.getState().tabs[0]
    expect(tab).toMatchObject({ id: "note-recover", path: null, recoveredFrom: "C:\\notes\\readme.md" })
    expect(documents.get(tab.id)).toMatchObject({ text: "恢复内容", lineEnding: "crlf" })
    expect(documents.isDirty(tab.id)).toBe(true)
    expect(api.writeNote).not.toHaveBeenCalled()
    const destroy = vi.spyOn(api, "destroyWindow").mockResolvedValue()
    const close = listener.mock.calls[0][0]
    const preventDefault = vi.fn()
    close({ preventDefault })
    close({ preventDefault })
    expect(preventDefault).toHaveBeenCalledTimes(2)
    await choose("cancel")
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(destroy).not.toHaveBeenCalled()
    expect(documents.isDirty(tab.id)).toBe(true)
    close({ preventDefault })
    await choose("discard")
    await vi.waitFor(() => expect(destroy).toHaveBeenCalledTimes(1))
    expect(api.checkpointDraft).toHaveBeenCalledWith(tab.id, null)
    expect(api.writeNote).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })
})

it("reopens saved files in reverse close order from disk", async () => {
  const id = named()
  const second = openTabFromNote("C:\\notes\\other.md", { text: "old", lineEnding: "lf" })
  await closeTab(id)
  await closeTab(second)
  const open = vi.spyOn(api, "openExternalNote").mockImplementation(async path => ({
    path, root: "C:\\notes", rootChanged: false, text: "fresh", lineEnding: "lf",
  }))
  await reopenClosed()
  expect(open.mock.calls[0][0]).toBe("C:\\notes\\other.md")
  expect(documents.get(useWorkspace.getState().activeId)?.text).toBe("fresh")
  await reopenClosed()
  expect(open.mock.calls[1][0]).toBe("C:\\notes\\readme.md")
})

it("does not display another note's save completion during 100 tab switches", async () => {
  const id = named()
  newUntitled()
  const other = useWorkspace.getState().activeId!
  for (let i = 0; i < 100; i++) {
    useWorkspace.getState().setActive(id)
    documents.setText(id, String(i))
    let finish!: () => void
    const pending = new Promise<void>(resolve => { finish = resolve })
    vi.mocked(api.writeNote).mockReturnValueOnce(pending)
    const saving = saveActive()
    await Promise.resolve()
    useWorkspace.getState().setActive(other)
    useWorkspace.getState().setStatus("editing")
    finish()
    await saving
    expect(useWorkspace.getState().status).toBe("editing")
    expect(documents.get(id)?.savedText).toBe(String(i))
  }
})

it("protects the external revision on the first write after keeping the local draft", async () => {
  const path = "C:/notes/external.md"
  const id = openTabFromNote(path, { text: "A", lineEnding: "lf" })
  useWorkspace.setState({ autoSave: false })
  documents.setText(id, "B")
  vi.spyOn(api, "readNote").mockResolvedValueOnce({ text: "external", lineEnding: "lf" })
  const changed = onFilesChanged([path])
  await choose("keep")
  await changed
  await saveActive()
  expect(api.writeNote).toHaveBeenLastCalledWith(path, "B", "lf", "external", false, true)
  documents.setText(id, "C")
  await saveActive()
  expect(api.writeNote).toHaveBeenLastCalledWith(path, "C", "lf", "B", false)
})

it("limits a skipped snapshot to one save", async () => {
  const id = named()
  for (const action of ["skip", "cancel"]) {
    documents.setText(id, action)
    vi.mocked(api.writeNote).mockRejectedValueOnce("snapshot-failed")
    const saving = saveActive()
    await choose(action)
    await saving
  }
  expect(vi.mocked(api.writeNote).mock.calls.map(call => call[4])).toEqual([false, true, false])
  expect(documents.isDirty(id)).toBe(true)
})

it("renames only confirmed links and leaves conflicted unsaved drafts untouched", async () => {
  const root = "C:/notes"
  const disk = {text:"[标题](old.md#part)",lineEnding:"lf" as const}
  const good = openTabFromNote(root+"/a.md",disk)
  const other = openTabFromNote(root+"/b.md",disk)
  useWorkspace.setState({root,autoSave:false})
  for (const id of [good,other]) documents.setText(id,disk.text+"\n新段落")
  vi.spyOn(api,"renamePath").mockResolvedValue([root+"/next.md", false])
  vi.spyOn(api,"listDir").mockResolvedValue(["a.md","b.md"].map(name=>({name,path:root+"/"+name,isDir:false})))
  vi.spyOn(api,"readNote").mockImplementation(async path=>path.endsWith("b.md")?{...disk,text:"external"}:disk)
  const run = renameEntry(root+"/old.md")
  await choose("ok","next")
  await vi.waitFor(()=>expect(useWorkspace.getState().dialog?.body).toContain("a.md"))
  expect(documents.get(good)?.text).toContain("old.md")
  await choose("ok")
  await vi.waitFor(()=>expect(useWorkspace.getState().dialog?.body).toBe(root+"/b.md"))
  await choose("cancel")
  await run
  expect(documents.get(good)?.text).toBe("[标题](next.md#part)\n新段落")
  expect(documents.isDirty(good)).toBe(true)
  expect(documents.get(other)?.text).toBe(disk.text+"\n新段落")
  expect(api.writeNote).not.toHaveBeenCalled()
})

it("keeps unsaved edits and the explicit workspace on a mixed drop", async () => {
  const id = named()
  documents.setText(id, "draft")
  const folder = "C:\\project"
  const notes = ["C:\\notes\\other.md", "C:\\notes\\readme.md"]
  vi.spyOn(api, "takeDrop").mockResolvedValue({ folder, notes, skipped: 0 })
  vi.spyOn(api, "openExternalNote").mockImplementation(async path => ({
    path, root: "C:\\notes", rootChanged: true, text: "disk", lineEnding: "lf",
  }))
  await openDroppedItems()
  const state = useWorkspace.getState()
  expect(state.root).toBe(folder)
  expect(state.tabs).toHaveLength(2)
  expect(state.activeId).toBe(id)
  expect(documents.get(id)?.text).toBe("draft")
  expect(api.writeNote).not.toHaveBeenCalled()
})

describe("independent workspaces", () => {
  function install() {
    const drafts = new Map<string,import("../../shared/api").Draft>()
    vi.mocked(api.checkpointDraft).mockImplementation(async (id,draft) => {
      if (draft) drafts.set(id,draft)
      else drafts.delete(id)
    })
    vi.mocked(api.recoverDrafts).mockImplementation(async ids =>
      [...drafts].filter(([id]) => !ids || ids.includes(id)).map(([id,draft]) => ({ id, ...draft })))
    vi.spyOn(api,"spaces").mockImplementation(async update => {
      const items = useWorkspace.getState().spaces
      return update ? [...items.filter(s => s.id !== update.id), update] : items
    })
    vi.spyOn(api,"readNote").mockResolvedValue({text:"第一稿",lineEnding:"lf"})
    useWorkspace.setState({root:"C:\\notes",autoSave:false})
    return drafts
  }

  it("reads the active tab first, preserving order and loading others only on demand", async () => {
    install()
    const first = named()
    const active = openTabFromNote("C:\\notes\\b.md",{text:"b",lineEnding:"lf"})
    await showRoot("D:\\other")
    await showRoot("C:\\notes")
    expect(api.readNote).toHaveBeenCalledTimes(1)
    expect(api.readNote).toHaveBeenCalledWith("C:\\notes\\b.md")
    expect(useWorkspace.getState().tabs.map(t=>t.id)).toEqual([first,active])
    expect(useWorkspace.getState().activeId).toBe(active)
    expect(documents.get(first)).toBeUndefined()
    await activateTab(first)
    expect(api.readNote).toHaveBeenCalledTimes(2)
    expect(documents.get(first)?.text).toBe("第一稿")
    await activateTab(active)
    await activateTab(first)
    expect(api.readNote).toHaveBeenCalledTimes(2)
  })

  it("closes unopened tabs without loading their contents",async()=>{
    install()
    named()
    openTabFromNote("C:\\notes\\later.md",{text:"later",lineEnding:"lf"},false)
    await showRoot("D:\\other")
    await showRoot("C:\\notes")
    expect(api.readNote).toHaveBeenCalledTimes(1)
    await closeAllTabs()
    expect(useWorkspace.getState().tabs).toHaveLength(0)
    expect(api.readNote).toHaveBeenCalledTimes(1)
  })

  it("keeps focus if an older deferred read finishes late",async()=>{
    install()
    const first=named()
    const second=openTabFromNote("C:\\notes\\two.md",{text:"two",lineEnding:"lf"})
    await showRoot("D:\\other")
    await showRoot("C:\\notes")
    let finish!:()=>void
    vi.mocked(api.readNote).mockImplementationOnce(()=>new Promise(resolve=>{
      finish=()=>resolve({text:"late",lineEnding:"lf"})
    }))
    const load=activateTab(first)
    await vi.waitFor(()=>expect(finish).toBeDefined())
    await activateTab(second)
    finish()
    await load
    expect(useWorkspace.getState().activeId).toBe(second)
    expect(documents.get(first)).toBeUndefined()
  })

  it("restores expanded folders and scroll without scanning collapsed siblings", async()=>{
    install()
    const root="C:\\notes"
    const path=root+"\\sub"
    vi.mocked(api.listDir).mockImplementation(async dir=>dir===root ? [
      {path, name:"sub",isDir:true},{path:root+"\\closed",name:"closed",isDir:true}
    ]:[])
    useWorkspace.setState({expanded:{[path]:true}})
    const aside=document.createElement("aside")
    aside.id="sidebar-panel"
    aside.innerHTML='<div class="tree-wrap"></div>'
    document.body.append(aside)
    const pane=aside.firstElementChild!
    try {
      pane.scrollTop=213
      await showRoot("D:\\other")
      pane.scrollTop=0
      await showRoot(root)
      await vi.waitFor(()=>expect(pane.scrollTop).toBe(213))
      expect(useWorkspace.getState().expanded[path]).toBe(true)
      expect(api.listDir).not.toHaveBeenCalledWith(root+"\\closed")
    } finally {aside.remove()}
  })

  it("does not abandon the current workspace when a suspended checkpoint is missing",async()=>{
    const drafts=install()
    const first=named()
    documents.setText(first,"local")
    await showRoot("D:\\other")
    drafts.clear()
    await expect(showRoot("C:\\notes")).rejects.toThrow()
    expect(useWorkspace.getState().root).toBe("D:\\other")
  })

  it("round trips dirty and untitled tabs in order without saving the original",async () => {
    const drafts = install()
    const first = named()
    documents.setText(first,"revised")
    newUntitled()
    const second = useWorkspace.getState().activeId!
    documents.setText(second,"scratch")
    await showRoot("D:\\other")
    expect(useWorkspace.getState().tabs).toHaveLength(0)
    expect(documents.get(first)).toBeUndefined()
    expect(drafts.size).toBe(2)
    expect(await prepareToQuit()).toBe(true)
    expect(drafts.size).toBe(2)
    await showRoot("C:\\notes")
    expect(useWorkspace.getState().tabs.map(tab=>tab.id)).toEqual([first,second])
    expect(useWorkspace.getState().activeId).toBe(second)
    expect(documents.get(first)?.text).toBe("revised")
    expect(documents.get(second)?.text).toBe("scratch")
    expect(documents.isDirty(first)).toBe(true)
    expect(api.writeNote).not.toHaveBeenCalled()
  })
  it("keeps a changed disk file separate from a suspended draft",async () => {
    install()
    const first=named()
    documents.setText(first,"local")
    await showRoot("D:\\other")
    vi.mocked(api.readNote).mockResolvedValue({text:"external",lineEnding:"lf"})
    await showRoot("C:\\notes")
    const tabs=useWorkspace.getState().tabs
    expect(tabs).toHaveLength(2)
    expect(documents.get(tabs[0].id)?.text).toBe("external")
    expect(tabs[1].path).toBeNull()
    expect(documents.get(tabs[1].id)?.text).toBe("local")
  })
  it("stays in the original workspace on a failed checkpoint",async()=>{
    install()
    const first=named()
    documents.setText(first,"local")
    vi.mocked(api.checkpointDraft).mockRejectedValueOnce(Error("disk-full"))
    await expect(showRoot("D:\\other")).rejects.toThrow("disk-full")
    expect(useWorkspace.getState().root).toBe("C:\\notes")
    expect(documents.get(first)?.text).toBe("local")
    expect(api.activateSpace).not.toHaveBeenCalled()
  })
  it("opens external notes without changing the active workspace",async()=>{
    install()
    named()
    vi.spyOn(api,"openExternalNote").mockResolvedValue({path:"D:\\external.md",root:"D:\\",rootChanged:true,text:"external",lineEnding:"lf"})
    await openExternalPath("D:\\external.md")
    expect(useWorkspace.getState().root).toBe("C:\\notes")
    expect(useWorkspace.getState().tabs).toHaveLength(2)
    expect(api.activateSpace).not.toHaveBeenCalled()
  })
})

it("cancels before moving and accepts move-only without touching article text", async () => {
  const root = "/notes", path = root + "/a.md"
  const disk = { text: "![pic](asset.png)", lineEnding: "lf" as const }
  const id = openTabFromNote(path, disk)
  useWorkspace.setState({root, autoSave: false})
  vi.spyOn(api, "listDir").mockResolvedValue([{path, name:"a.md", isDir:false}])
  const rename = vi.spyOn(api, "renamePath").mockResolvedValue([root+"/docs/a.md", false])
  const cancel = moveEntry(path, root+"/docs")
  await vi.waitFor(() => expect(useWorkspace.getState().dialog?.body).toContain(path))
  await choose("cancel")
  await cancel
  expect(rename).not.toHaveBeenCalled()
  const move = moveEntry(path, root+"/docs")
  await vi.waitFor(() => expect(useWorkspace.getState().dialog?.body).toContain(path))
  await choose("skip")
  await move
  expect(rename).toHaveBeenCalledWith(path,"a.md",root+"/docs")
  expect(documents.get(id)?.text).toBe(disk.text)
  expect(useWorkspace.getState().tabs.find(tab => tab.id === id)?.path).toBe(root+"/docs/a.md")
  expect(api.writeNote).not.toHaveBeenCalled()
})

it("rejects moves into descendants, the current parent or outside the workspace", async () => {
  useWorkspace.setState({root:"/notes"})
  const rename = vi.spyOn(api, "renamePath")
  for (const folder of ["/notes/a/b", "/notes", "/other"]) await moveEntry("/notes/a",folder)
  expect(rename).not.toHaveBeenCalled()
})

it("removes stale tabs from other workspaces but preserves their detached drafts", async () => {
  const space = {id:"other", root:"/books", active:"clean", pinned:true, expanded:["/notes/docs","/books"],
    tabs:["clean","dirty"].map(id => ({ id, path:"/notes/docs/"+id+".md", sourceMode:false, draft:id==="dirty" }))}
  useWorkspace.setState({spaces:[space]})
  vi.spyOn(api,"deletePath").mockResolvedValue(false)
  const save = vi.spyOn(api,"spaces").mockImplementation(async entry => entry ? [entry] : [])
  const run = deleteEntry("/notes/docs")
  await choose("delete")
  await run
  expect(save.mock.calls[0][0]).toMatchObject({ active:"dirty", expanded:["/books"],
    tabs:[{ id:"dirty", path:null, draft:true }] })
})

it("only jumps to a valid line and leaves the document unchanged", async () => {
  const previous = editorBridge.current
  const dispatch = vi.fn()
  const focus = vi.fn()
  const doc = {lines:3, lineAt:() => ({number:1}), line:(n:number) => ({from:n*4})}
  editorBridge.current = {view:{state:{doc,selection:{main:{head:0}}}, dispatch, focus}} as unknown as typeof previous
  try {
    const run = jumpLine()
    await choose("ok", "4")
    expect(dispatch).not.toHaveBeenCalled()
    await choose("ok", "2")
    await run
    expect(dispatch).toHaveBeenCalledWith({selection:{anchor:8}, scrollIntoView:true})
    expect(focus).toHaveBeenCalledOnce()
  } finally { editorBridge.current = previous }
})

it("updates an open article after it moves without silently saving its draft", async () => {
  const root = "/notes", path = root + "/a.md"
  const disk = {text:"![pic](assets/a.png)", lineEnding:"lf" as const}
  const id = openTabFromNote(path, disk)
  documents.setText(id, disk.text+" edited")
  useWorkspace.setState({root, autoSave:false})
  vi.spyOn(api,"listDir").mockResolvedValue([{path,name:"a.md",isDir:false}])
  vi.spyOn(api,"readNote").mockResolvedValue(disk)
  vi.spyOn(api,"renamePath").mockResolvedValue([root+"/docs/a.md",false])
  const move = moveEntry(path,root+"/docs")
  await choose("ok")
  await move
  expect(documents.get(id)?.text).toBe("![pic](../assets/a.png) edited")
  expect(documents.isDirty(id)).toBe(true)
  expect(api.writeNote).not.toHaveBeenCalled()
})
