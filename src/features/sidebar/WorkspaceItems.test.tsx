/** @vitest-environment jsdom */
import { flushSync } from "react-dom"
import { createRoot } from "react-dom/client"
import { afterEach, expect, it, vi } from "vitest"
import { api } from "../../shared/api"
import { useWorkspace } from "../workspace/store"
import { Backlinks, ownerOf, WorkspaceItems } from "./WorkspaceItems"
import { emptySpace } from "../workspace/workspace"
import { invalidateIndex } from "../knowledge/knowledge"

afterEach(() => {
  useWorkspace.setState({spaces:[]})
  invalidateIndex()
  vi.restoreAllMocks()
  document.body.replaceChildren()
})

it("groups only descendant shortcuts without indexing the workspace",()=>{
  const parent={...emptySpace("C:\\Docs"),pinned:true}
  const child={...emptySpace("C:\\Docs\\weekly"),pinned:true}
  const sibling={...emptySpace("C:\\Docs2"),pinned:true}
  const spaces=[child,parent,sibling]
  expect(ownerOf(spaces,child.root)).toBe(parent)
  expect(ownerOf(spaces,sibling.root)).toBeUndefined()
  useWorkspace.setState({spaces})
  const read=vi.spyOn(api,"listDir")
  const view=createRoot(document.body.appendChild(document.createElement("div")))
  flushSync(()=>view.render(<WorkspaceItems root={parent.root} close={()=>{}} saved={["C:\\Docs\\legacy.md"]}/>))
  expect(document.querySelectorAll(".space-row")).toHaveLength(3)
  expect(document.querySelector("[data-child]")?.textContent).toContain("weekly")
  expect(document.body.textContent).not.toContain("legacy.md")
  flushSync(()=>document.querySelector<HTMLButtonElement>("button[aria-expanded]")!.click())
  expect(document.body.textContent).toContain("legacy.md")
  expect(read).not.toHaveBeenCalled()
  view.unmount()
})

it("computes backlinks only on request, ignoring markdown examples",async()=>{
  const root="/Users/writer/notes"
  vi.spyOn(api,"listDir").mockResolvedValue(["link.md","example.md"].map(name=>({name,path:root+"/"+name,isDir:false})))
  vi.spyOn(api,"readNote").mockImplementation(async path=>({
    text:path.endsWith("link.md")?"[open](dest.md)":"\x60[example](dest.md)\x60",lineEnding:"lf",
  }))
  const view=createRoot(document.body.appendChild(document.createElement("div")))
  flushSync(()=>view.render(<Backlinks root={root} path={root+"/dest.md"} close={()=>{}}/>))
  await vi.waitFor(()=>expect(document.body.textContent).toContain("link.md"))
  expect(document.body.textContent).not.toContain("example.md")
  view.unmount()
})

it("pins recent directories without switching workspaces and labels duplicates by parent", async () => {
  const root = "C:/notes"
  const update = vi.spyOn(api, "spaces").mockImplementation(async item => item ? [item] : [])
  const open = vi.spyOn(api, "openKnownRoot")
  const view = createRoot(document.body.appendChild(document.createElement("div")))
  flushSync(() => view.render(<WorkspaceItems root={root} recent={[root, "D:/archive/notes"]} saved={[]} close={() => {}} />))
  const rows = document.querySelectorAll(".space-row")
  expect(rows[0].querySelector("[aria-current]")).toBeTruthy()
  expect(rows[1].textContent).toContain("D:/archive")
  flushSync(() => rows[1].querySelector<HTMLButtonElement>(".space-pin")!.click())
  await vi.waitFor(() => expect(update).toHaveBeenCalledWith(expect.objectContaining({root:"D:/archive/notes",pinned:true})))
  expect(open).not.toHaveBeenCalled()
  view.unmount()
})

it("offers relocation of offline pins without switching or unpinning on cancel", async () => {
  const folder={...emptySpace("D:/offline"),pinned:true}
  useWorkspace.setState({spaces:[folder]})
  vi.spyOn(api,"offlineSpaces").mockResolvedValue([folder.root])
  const pick=vi.spyOn(api,"pickFolder").mockResolvedValue(null)
  const open=vi.spyOn(api,"openKnownRoot")
  const view=createRoot(document.body.appendChild(document.createElement("div")))
  flushSync(()=>view.render(<WorkspaceItems root={null} saved={[]} close={()=>{}}/>))
  await vi.waitFor(()=>expect(document.querySelector("[data-offline]")).toBeTruthy())
  document.querySelector<HTMLButtonElement>("[data-offline]")!.click()
  await vi.waitFor(()=>expect(pick).toHaveBeenCalledOnce())
  expect(open).not.toHaveBeenCalled()
  expect(useWorkspace.getState().spaces[0].pinned).toBe(true)
  view.unmount()
})
