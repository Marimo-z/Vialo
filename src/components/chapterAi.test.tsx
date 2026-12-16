// @vitest-environment jsdom
import { createElement } from "react"
import { flushSync } from "react-dom"
import { createRoot } from "react-dom/client"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { toggleSource, toggleSplitPreview, toggleReadOnlyMode } from "../prefs"
import { cycleLineEnding } from "../workspace"
import { App } from "../App"
import { editorSnapshot } from "../ai/apply"
import { useAiSession } from "../ai/session"
import { documents } from "../docs"
import { editorBridge } from "../editor/bridge"
import { t } from "../i18n"
import { useWorkspace } from "../store"

const stream = vi.hoisted(() => ({
  start: vi.fn<typeof import("../ai/client").startAiChat>(),
  cancel: vi.fn<typeof import("../ai/client").cancelAiChat>(),
}))
vi.mock("../ai/client", () => ({ startAiChat: stream.start, cancelAiChat: stream.cancel }))
vi.mock("../workspace", async (importOriginal) => ({
  ...await importOriginal<typeof import("../workspace")>(),
  startWorkspace: vi.fn(),
  syncWindowTitle: vi.fn(),
}))

const source = "# Same\n\nFirst\n\nSame\n====\n\nSecond  \n\n## Child\n\nChild body\n"
const other = "# Other\n\nUnrelated\n"
const firstId = "first"
const otherId = "other"
const initialSession = useAiSession.getInitialState()
const initialWorkspace = useWorkspace.getInitialState()
const realOnDoc = editorBridge.onDoc
let host: HTMLDivElement
let root: ReturnType<typeof createRoot>
let scrolled: string[]
let handlers: Parameters<typeof stream.start>[2][]
let dispose: ReturnType<typeof vi.fn>

beforeEach(() => {
  scrolled = []
  handlers = []
  dispose = vi.fn()
  vi.stubGlobal("CSS", { escape: (id: string) => id })
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} })
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect())
  Object.defineProperty(Element.prototype, "scrollIntoView", {
    configurable: true,
    value(this: Element) { scrolled.push(this.id) },
  })
  Object.defineProperty(Range.prototype, "getClientRects", {
    configurable: true, value: () => [],
  })
  Object.defineProperty(Range.prototype, "getBoundingClientRect", {
    configurable: true, value: () => new DOMRect(),
  })

  stream.start.mockReset().mockImplementation(async (_messages, _provider, callbacks) => {
    handlers.push(callbacks)
    return { requestId: handlers.length, dispose }
  })
  stream.cancel.mockReset().mockResolvedValue(undefined)
  useAiSession.setState({
    ...initialSession,
    config: {
      providers: [{ id: "example", name: "Example", preset: "custom", model: "mock", baseUrl: "", apiKey: "" }],
      activeProviderId: "example",
      prompts: {},
    },
  })
  documents.create(firstId, source, "lf")
  documents.create(otherId, other, "lf")
  editorBridge.onDoc = (id, text, line, changed) => {
    if (changed) documents.setText(id, text)
    documents.setCursor(id, line, editorBridge.current?.view?.state.selection.main.head ?? 0)
  }
  useWorkspace.setState({
    ...initialWorkspace, ready: true, activeId: firstId, sidebarCollapsed: false,
    sidebarMode: "outline", splitPreview: true, aiPanelWidth: 280, aiPanelOpen: false,
    tabs: [
      { id: firstId, path: "C:/notes/first.md", sourceMode: true, lineEnding: "lf" },
      { id: otherId, path: "C:/notes/other.md", sourceMode: true, lineEnding: "lf" },
    ],
  })
  host = document.createElement("div")
  document.body.append(host)
  root = createRoot(host)
  flushSync(() => root.render(createElement(App)))
})

afterEach(async () => {
  await useAiSession.getState().stop()
  root.unmount()
  host.remove()
  documents.remove(firstId)
  documents.remove(otherId)
  editorBridge.onDoc = realOnDoc
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  Reflect.deleteProperty(Element.prototype, "scrollIntoView")
  Reflect.deleteProperty(Range.prototype, "getClientRects")
  Reflect.deleteProperty(Range.prototype, "getBoundingClientRect")
})

function button(key: Parameters<typeof t>[0]) {
  const selector = key === "aiPolishDefault" ? "#ai-panel .ai-chip-row button" : "#ai-panel button"
  return [...host.querySelectorAll<HTMLButtonElement>(selector)]
    .find((item) => item.textContent === t(key))!
}

function stageSecondSection() {
  const outline = host.querySelectorAll<HTMLButtonElement>(".outline-item")
  flushSync(() => outline[1].click())
  expect(editorBridge.current!.view!.state.selection.main.head).toBe(source.indexOf("Same\n===="))
  flushSync(() => host.querySelectorAll<HTMLButtonElement>(".outline-ai")[1].click())
}

function generate(result = "Improved **second**") {
  flushSync(() => button("aiPolishDefault").click())
  flushSync(() => {
    handlers.at(-1)!.onChunk(result)
    handlers.at(-1)!.onDone()
  })
}

it("locates a duplicate in the split view, stages its own body, compares Markdown, and undoes one confirmed edit", async () => {
  stageSecondSection()
  await vi.waitFor(() => expect(scrolled).toContain("same-1"))
  expect(host.querySelector(".ai-chapter")?.textContent).toContain("first")
  expect(host.querySelector(".ai-context-hint")?.textContent).toContain("8–8")
  expect(document.activeElement).toBe(button("aiPolishDefault"))
  expect(stream.start).not.toHaveBeenCalled()
  expect(documents.get(firstId)?.text).toBe(source)

  generate()
  expect(stream.start.mock.calls[0][0].at(-1)?.content).toContain("Second  \n")
  expect(stream.start.mock.calls[0][0].at(-1)?.content).not.toContain("Child body")
  expect([...host.querySelectorAll(".ai-review pre")].map((item) => item.textContent))
    .toEqual(["Second  ", "Improved **second**"])
  expect(documents.get(firstId)?.text).toBe(source)

  flushSync(() => button("aiReplaceSection").click())
  expect(documents.get(firstId)?.text).toBe(source.replace("Second  ", "Improved **second**"))
  flushSync(() => editorBridge.current!.undo())
  expect(documents.get(firstId)?.text).toBe(source)
})

it("disables writing on another tab, read-only mode, edited text, or after a reload", () => {
  stageSecondSection()
  flushSync(() => button("aiPolishDefault").click())
  flushSync(() => useWorkspace.setState({ activeId: otherId }))
  flushSync(() => {
    handlers[0].onChunk("Suggestion")
    handlers[0].onDone()
  })
  expect(button("aiReplaceSection").disabled).toBe(true)
  expect(button("aiCopy").disabled).toBe(false)
  expect(documents.get(otherId)?.text).toBe(other)

  flushSync(() => useWorkspace.setState({ activeId: firstId, readOnlyMode: true }))
  expect(button("aiReplaceSection").disabled).toBe(true)
  flushSync(() => useWorkspace.setState({ readOnlyMode: false }))
  expect(button("aiReplaceSection").disabled).toBe(false)
  flushSync(() => editorBridge.current!.view!.dispatch({ changes: { from: 0, insert: "Edited\n" } }))
  expect(button("aiReplaceSection").disabled).toBe(true)
  expect(button("aiRetry").disabled).toBe(true)
  expect(button("aiCopy").disabled).toBe(false)

  flushSync(() => editorBridge.current!.undo())
  expect(button("aiReplaceSection").disabled).toBe(false)
  flushSync(() => useWorkspace.getState().bumpDoc(firstId))
  expect(button("aiReplaceSection").disabled).toBe(true)
})

it("locks controls while streaming and ignores old chunks after stopping and retrying", async () => {
  stageSecondSection()
  flushSync(() => button("aiPolishDefault").click())
  expect(button("aiChat").disabled).toBe(true)
  expect(button("aiPolishDefault").disabled).toBe(true)
  flushSync(() => handlers[0].onChunk("Partial"))
  await useAiSession.getState().stop()
  expect(stream.cancel).toHaveBeenCalledWith(1)
  expect(dispose).toHaveBeenCalledOnce()
  expect(useAiSession.getState().draftComplete).toBe(false)
  expect(documents.get(firstId)?.text).toBe(source)

  flushSync(() => void useAiSession.getState().retry())
  expect(stream.start.mock.calls[1][0]).toEqual(stream.start.mock.calls[0][0])
  flushSync(() => {
    handlers[0].onChunk("Old")
    handlers[0].onDone()
    handlers[1].onChunk("New partial")
    handlers[1].onError("network")
  })
  expect(useAiSession.getState().draft).toBe("New partial")
  expect(button("aiReplaceSection")).toBeUndefined()

  flushSync(() => void useAiSession.getState().retry())
  flushSync(() => {
    handlers[2].onChunk("Final")
    handlers[2].onDone()
  })
  expect(button("aiReplaceSection").disabled).toBe(false)
})

it.each(["write", "chat"] as const)("inserts %s output at the original selection end and keeps selected text", (mode) => {
  const from = source.indexOf("First")
  const to = from + "First".length
  flushSync(() => {
    editorBridge.current!.view!.dispatch({ selection: { anchor: to, head: from } })
    useWorkspace.setState({ aiPanelOpen: true })
    useAiSession.getState().setMode(mode)
    void useAiSession.getState().send({ ...editorSnapshot(), prompt: "Generate text" })
    editorBridge.current!.view!.dispatch({ selection: { anchor: 0 } })
  })
  flushSync(() => {
    handlers[0].onChunk(" edited")
    handlers[0].onDone()
  })
  flushSync(() => button("aiInsertCaptured").click())
  expect(documents.get(firstId)?.text).toBe(source.replace("First", "First edited"))
})

it("uses the same review for selected text and replaces the captured selection only", () => {
  const from = source.indexOf("First")
  flushSync(() => {
    editorBridge.current!.view!.dispatch({ selection: { anchor: from, head: from + "First".length } })
    useWorkspace.setState({ aiPanelOpen: true })
    useAiSession.getState().setMode("polish")
  })
  generate("Revised")
  expect([...host.querySelectorAll(".ai-review pre")].map((item) => item.textContent))
    .toEqual(["First", "Revised"])
  flushSync(() => editorBridge.current!.view!.dispatch({ selection: { anchor: 0 } }))
  flushSync(() => button("aiReplaceSelection").click())
  expect(documents.get(firstId)?.text).toBe(source.replace("First", "Revised"))
})

it("explains unavailable section actions for empty and oversized bodies", () => {
  flushSync(() => {
    const body = "# Empty\n\n## Large\n\n" + "x".repeat(12_001)
    documents.replace(firstId, body, "lf", false)
    useWorkspace.getState().bumpDoc(firstId)
  })
  const actions = host.querySelectorAll<HTMLButtonElement>(".outline-ai")
  expect(actions[0].title).toBe(t("aiSectionEmpty"))
  expect(actions[1].title).toBe(t("aiSectionTooLong"))
  actions[1].click()
  expect(useAiSession.getState().chapter).toBeNull()
  expect(stream.start).not.toHaveBeenCalled()
})

it("restores single-pane mode, respects explicit source and keeps read-only navigation usable", () => {
  flushSync(() => useWorkspace.setState((state) => ({
    tabs: state.tabs.map((tab) => ({ ...tab, sourceMode: false })),
  })))
  const view = editorBridge.current!.view!
  flushSync(() => view.dispatch({ selection: { anchor: 2, head: 5 } }))
  flushSync(toggleSplitPreview)
  expect(view.dom.classList.contains("is-live")).toBe(true)
  flushSync(toggleSplitPreview)
  flushSync(toggleSource)
  expect(useWorkspace.getState().splitPreview).toBe(false)
  expect(view.dom.classList.contains("is-source")).toBe(true)
  flushSync(toggleReadOnlyMode)
  expect(view.state.selection.main.from).toBe(2)
  expect(view.state.selection.main.to).toBe(5)
  flushSync(() => {
    cycleLineEnding()
    view.dispatch({ changes: { from: 0, insert: "blocked" } })
    editorBridge.current!.insert("blocked")
    useWorkspace.getState().setFind(true, true)
  })
  expect(view.state.doc.toString()).toBe(source)
  expect(documents.get(firstId)?.lineEnding).toBe("lf")
  expect(useWorkspace.getState().replaceOpen).toBe(false)
  flushSync(() => view.dispatch({ selection: { anchor: 8 } }))
  expect(view.state.selection.main.head).toBe(8)
  flushSync(toggleReadOnlyMode)
  expect(view.state.readOnly).toBe(false)
  expect(view.state.selection.main.head).toBe(8)
})
