/** @vitest-environment jsdom */
import { createElement, Fragment } from "react"
import { flushSync } from "react-dom"
import { createRoot } from "react-dom/client"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { api } from "../../shared/api"
import { documents } from "../../shared/docs"
import { editorBridge } from "./bridge"
import { useWorkspace } from "../workspace/store"
import { newUntitled, openLink, openTabFromNote } from "../workspace/workspace"
import { renderMarkdown, renderPreview } from "../export/markdown"
import { EditorPane } from "./EditorPane"
import { PreviewPane } from "./PreviewPane"

beforeEach(() => {
  vi.spyOn(api, "setTitle").mockResolvedValue()
  useWorkspace.setState({ tabs: [], activeId: null, tabViews: {} })
})
afterEach(() => {
  for (const { id } of useWorkspace.getState().tabs) documents.remove(id)
  vi.restoreAllMocks()
})

it("follows a fragment in an untitled note and ignores unknown or malformed fragments", async () => {
  newUntitled()
  const id = useWorkspace.getState().activeId!
  const source = "intro\n\n# 安装\n# 安装\n"
  documents.setText(id, source)
  await openLink("#%E5%AE%89%E8%A3%85-1")
  expect(documents.get(id)).toMatchObject({ cursorHead: source.lastIndexOf("# 安装"), cursorLine: 4 })
  expect(await openLink("#bad%")).toBeUndefined()
  expect(documents.get(id)?.cursorLine).toBe(4)
})

it("doesn't activate a late disk read after the user switches documents", async () => {
  openTabFromNote("C:/notes/start.md", { text: "# Start", lineEnding: "lf" })
  let release!: () => void
  vi.spyOn(api, "readNote").mockImplementation(() => new Promise((resolve) => {
    release = () => resolve({ text: "# 安装", lineEnding: "lf" })
  }))
  const opening = openLink("指南.md#安装")
  newUntitled()
  const id = useWorkspace.getState().activeId
  release()
  await opening
  expect(useWorkspace.getState().activeId).toBe(id)
  expect(useWorkspace.getState().tabs).toHaveLength(2)
})

it.each([false, true])("jumps from split preview to the actual heading in both panes (cached tab: %s)", async (cached) => {
  const note = { text: "[TOC]\n\n# 安装\n\n## 安装\n", lineEnding: "lf" as const }
  const read = vi.spyOn(api, "readNote").mockResolvedValue(note)
  if (cached) {
    const target = openTabFromNote("C:/notes/指南.md", { ...note, text: "# Old disk title" })
    documents.setText(target, note.text)
  }
  useWorkspace.setState({ tabViews: { "C:/notes/指南.md": { cursor: 1, scrollTop: 40 } } })
  const fragment = cached ? "安装-1" : "安装"
  const targetLine = cached ? 5 : 3
  const source = `[TOC]\n# 本页\n\n[打开指南](指南.md#${fragment})\n`
  const sourceId = openTabFromNote("C:/notes/start.md", { text: source, lineEnding: "lf" })
  const scrolled: string[] = []
  const props: [object, string, unknown][] = [
    [Element.prototype, "scrollIntoView", function(this: Element) { scrolled.push(this.id) }],
    [Range.prototype, "getClientRects", () => []],
    [Range.prototype, "getBoundingClientRect", () => new DOMRect()],
  ]
  const previous = props.map(([proto, key]) => Object.getOwnPropertyDescriptor(proto, key))
  props.forEach(([proto, key, value]) => Object.defineProperty(proto, key, { configurable: true, value }))
  const host = document.createElement("div")
  document.body.append(host)
  const root = createRoot(host)
  function Split() {
    const id = useWorkspace((s) => s.activeId)!
    return createElement(Fragment, null,
      createElement(EditorPane, { id, generation: 0, sourceMode: true, noteDir: "C:/notes" }),
      createElement(PreviewPane, { id, noteDir: "C:/notes" }),
    )
  }
  try {
    flushSync(() => root.render(createElement(Split)))
    await vi.waitFor(() => expect(host.querySelector(".preview-article nav a")).toBeTruthy())
    host.querySelector<HTMLAnchorElement>(".preview-article nav a")!.click()
    await vi.waitFor(() => expect(scrolled).toContain("本页"))
    expect(editorBridge.current!.view!.state.selection.main.head).toBe(source.indexOf("# 本页"))
    const link = [...host.querySelectorAll<HTMLAnchorElement>(".preview-article a")].find((a) => a.textContent === "打开指南")!
    link.click()
    await vi.waitFor(() => expect(scrolled).toContain(fragment))
    const targetId = useWorkspace.getState().activeId
    expect(targetId).not.toBe(sourceId)
    expect(documents.get(targetId)).toMatchObject({ cursorLine: targetLine, cursorHead: note.text.indexOf(cached ? "## 安装" : "# 安装") })
    const state = editorBridge.current!.view!.state
    expect(state.doc.toString()).toBe(note.text)
    expect(state.doc.lineAt(state.selection.main.head).number).toBe(targetLine)
    expect(read).toHaveBeenCalledTimes(cached ? 0 : 1)
  } finally {
    root.unmount()
    host.remove()
    props.forEach(([proto, key], i) => {
      if (previous[i]) Object.defineProperty(proto, key, previous[i]!)
      else Reflect.deleteProperty(proto, key)
    })
  }
})

it("maps preview blocks to document lines without adding markers to exports", () => {
  const source = [
    "---", "title: Test", "---", "# Title", "", "Text", "", "- item", "",
    "> quote", "", "| a |", "|---|", "| b |", "", "```js", "code", "```",
  ].join("\n")
  const article = document.createElement("article")
  article.innerHTML = renderPreview(source).html
  expect(Array.from(article.children, (element) => element.getAttribute("data-preview-line")))
    .toEqual(["4", "6", "8", "10", "12", "16"])
  expect(renderMarkdown(source)).not.toContain("data-preview-line")
})
