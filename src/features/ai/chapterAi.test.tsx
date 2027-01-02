// @vitest-environment jsdom
import { createElement } from "react"
import { flushSync } from "react-dom"
import { createRoot } from "react-dom/client"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { toggleSource, toggleSplitPreview, toggleReadOnlyMode } from "../settings/prefs"
import { cycleLineEnding } from "../workspace/workspace"
import { api } from "../../shared/api"
import { App } from "../../app/App"
import { editorSnapshot } from "./apply"
import { saveTranslationLanguage, systemLanguage, translationTarget } from "./translation"
import { TranslationCard } from "./TranslationCard"
import { useAiSession } from "./session"
import { documents } from "../../shared/docs"
import { editorBridge } from "../editor/bridge"
import { useDictionary } from "../editor/spelling"
import { t } from "../../shared/i18n"
import { useWorkspace } from "../workspace/store"

const stream = vi.hoisted(() => ({
  start: vi.fn<typeof import("./client").startAiChat>(),
  cancel: vi.fn<typeof import("./client").cancelAiChat>(),
}))
vi.mock("./client", () => ({ startAiChat: stream.start, cancelAiChat: stream.cancel }))
vi.mock("../workspace/workspace", async (importOriginal) => ({
  ...await importOriginal<typeof import("../workspace/workspace")>(),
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
let dispose: ReturnType<typeof vi.fn<() => void>>

beforeEach(async () => {
  vi.spyOn(api, "isAlwaysOnTop").mockResolvedValue(false)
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
  // App lazy-loads EditorPane. Wait for the real editor before driving its selection.
  await vi.waitFor(() => expect(editorBridge.current?.view).toBeTruthy(), { timeout: 5000 })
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

it("keeps one set of global controls across toolbar, read-only, focus and welcome states", () => {
  const controls = (parent: string) => {
    expect(host.querySelectorAll(".panel-toggle")).toHaveLength(3)
    expect(host.querySelectorAll(parent+" .panel-toggle")).toHaveLength(3)
    return host.querySelector<HTMLButtonElement>(parent+" .panel-toggle-left")!
  }
  flushSync(() => useWorkspace.setState({ toolbarVisible: true }))
  const left = controls(".workspace-toolbar")
  expect(left.getAttribute("aria-pressed")).toBe("true")
  expect(host.querySelector(".workspace-toolbar .panel-toggle-right")?.getAttribute("aria-pressed")).toBe("false")
  flushSync(() => left.click())
  expect(host.querySelector(".sidebar")).toBeNull()
  flushSync(() => useWorkspace.setState({ readOnlyMode:true }))
  controls(".workspace-toolbar")
  expect(host.querySelector(".workspace-readonly")?.textContent).toBe(t("readOnlyMode"))
  expect(host.querySelector(".workspace-format[inert]")).not.toBeNull()
  flushSync(() => useWorkspace.setState({ toolbarVisible: false }))
  controls(".tabstrip")
  expect(host.querySelector(".workspace-toolbar")).toBeNull()
  flushSync(() => useWorkspace.setState({focusMode:true}))
  expect(host.querySelector(".panel-toggle")).toBeNull()
  flushSync(() => useWorkspace.setState({ focusMode:false, tabs: [], activeId: null, toolbarVisible: true, readOnlyMode: false }))
  expect(host.querySelector(".format-toolbar")).toBeNull()
  const restored = controls(".workspace-toolbar")
  flushSync(() => useWorkspace.setState({ compactPanels: true, aiPanelOpen: true }))
  flushSync(() => restored.click())
  expect(useWorkspace.getState().aiPanelOpen).toBe(false)
  expect(restored.getAttribute("aria-pressed")).toBe("true")
})

it("switches Markdown, TXT and log modes and uses distinct document glyphs", () => {
  const view = editorBridge.current!.view!
  const select = (path: string) => flushSync(() => useWorkspace.setState(state => ({
    tabs: state.tabs.map(tab => tab.id === otherId ? { ...tab, path, sourceMode: false } : tab),
    activeId: otherId, toolbarVisible: true,
  })))
  select("C:/notes/other.TXT")
  const icons = [...host.querySelectorAll(".tab-name .tree-icon")]
  expect(icons).toHaveLength(2)
  expect(icons[0].firstElementChild?.outerHTML).toBe(icons[1].firstElementChild?.outerHTML)
  expect(icons[0].lastElementChild?.outerHTML).not.toBe(icons[1].lastElementChild?.outerHTML)
  expect(view.dom.classList.contains("is-plain")).toBe(true)
  expect(view.state.readOnly).toBe(false)
  flushSync(() => view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: "1. text" }, selection: { anchor: 7 } }))
  flushSync(() => {
    view.contentDOM.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", keyCode: 13, bubbles: true, cancelable: true }))
  })
  expect(view.state.doc.toString()).toBe("1. text\n")
  select("C:/notes/server.log")
  expect(view.state.readOnly).toBe(true)
  expect(host.querySelector(".format-toolbar")).toBeNull()
  flushSync(() => useWorkspace.setState({ activeId: firstId }))
  expect(view.state.readOnly).toBe(false)
  expect(view.state.doc.toString()).toBe(source)
})

it("keeps toolbar undo and redo in sync with editor shortcuts", () => {
  flushSync(() => useWorkspace.setState({ toolbarVisible: true }))
  const view = editorBridge.current!.view!
  const historyButton = (action: "undo" | "redo") =>
    host.querySelector<HTMLButtonElement>(`.format-toolbar button[aria-label="${t(action)}"]`)!
  const mac = /mac/i.test(navigator.platform)
  const press = (key: string, shiftKey = false) => flushSync(() => {
    view.contentDOM.dispatchEvent(new KeyboardEvent("keydown", {
      key, keyCode: key.toUpperCase().charCodeAt(0), shiftKey, ctrlKey: !mac, metaKey: mac, bubbles: true, cancelable: true,
    }))
  })
  const original = view.state.doc.toString()
  expect(historyButton("undo").disabled).toBe(true)
  flushSync(() => view.dispatch({ changes: { from: 0, insert: "abc" } }))
  expect(historyButton("undo").disabled).toBe(false)
  expect(historyButton("redo").disabled).toBe(true)
  flushSync(() => historyButton("undo").click())
  expect(view.state.doc.toString()).toBe(original)
  expect(historyButton("redo").disabled).toBe(false)
  press("Z", true)
  expect(view.state.doc.toString()).toBe("abc" + original)
  press("z")
  expect(view.state.doc.toString()).toBe(original)
  flushSync(() => historyButton("redo").click())
  expect(view.state.doc.toString()).toBe("abc" + original)
  expect(historyButton("redo").disabled).toBe(true)
  if (!mac) {
    press("z")
    press("y")
    expect(view.state.doc.toString()).toBe("abc" + original)
  }
})

it("uses one spelling selector for language and off at the end of editor preferences", async () => {
  try {
    flushSync(() => useDictionary.setState({ language: "", languages: ["en-US", "en-GB"] }))
    flushSync(() => host.querySelector<HTMLButtonElement>(".spelling-toggle")!.click())
    flushSync(() => host.querySelector<HTMLButtonElement>(".spelling-popup button:last-child")!.click())
    await vi.waitFor(() => expect(host.querySelector("[data-spelling-settings] select")).toBeTruthy())
    const select = host.querySelector<HTMLSelectElement>("[data-spelling-settings] select")!
    expect(document.activeElement).toBe(select)
    expect(host.querySelector("[data-spelling-settings] input")).toBeNull()
    expect([...host.querySelectorAll(".settings-pane .settings-row")].at(-1)?.contains(select)).toBe(true)
    expect(select.value).toBe("off")
    for (const value of ["en-GB", "", "off"]) {
      select.value = value
      flushSync(() => select.dispatchEvent(new Event("change", { bubbles: true })))
      expect(useWorkspace.getState().spellcheck).toBe(value !== "off")
      expect(select.value).toBe(value)
      if (value !== "off") expect(useDictionary.getState().language).toBe(value)
    }
  } finally {
    useDictionary.setState({ language: "", languages: [] })
    localStorage.removeItem("vialo.spelling.language")
  }
})

it("selects an installed dictionary, corrects a marked word and undoes it", async () => {
  const view = editorBridge.current!.view!
  const start = source.indexOf("First")
  vi.stubGlobal("__TAURI_INTERNALS__", { invoke: vi.fn(async (command: string) =>
    command === "spell_check" ? [[start, start + 5, ["Firsts", "Firstborn", "Firstly", "Fist"]]] : undefined) })
  try {
    expect(useWorkspace.getState().spellcheck).toBe(false)
    expect(view.contentDOM.getAttribute("spellcheck")).toBe("false")
    flushSync(() => useDictionary.setState({ language: "", languages: ["en-US"] }))
    flushSync(() => host.querySelector<HTMLButtonElement>(".spelling-toggle")!.click())
    expect(host.querySelector(".spelling-popup")?.textContent).not.toContain(t("spellcheckHint"))
    flushSync(() => host.querySelector<HTMLButtonElement>(".spelling-popup button:has(small)")!.click())
    expect(useWorkspace.getState().spellcheck).toBe(true)
    expect(view.contentDOM.getAttribute("spellcheck")).toBe("false")
    await vi.waitFor(() => expect(host.querySelector(".cm-spelling")?.textContent).toBe("First"), { timeout: 2500 })
    vi.spyOn(view, "posAtCoords").mockReturnValue(start + 1)
    flushSync(() => view.contentDOM.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })))
    const suggestion = [...host.querySelectorAll<HTMLButtonElement>(".ctx-stack button")].find(item => item.textContent === "Firsts")
    expect(suggestion).toBeTruthy()
    expect(host.querySelectorAll(".ctx-spelling button")).toHaveLength(2)
    flushSync(() => host.querySelector<HTMLButtonElement>(".ctx-spelling .ctx-row > button")!.click())
    expect(host.querySelector(".ctx-spelling .ctx-sub")?.textContent).toContain("Firstly")
    for (const label of [t("spellOnce"), t("spellAll"), t("spellAdd")]) {
      expect(host.querySelector(".ctx-spelling")?.textContent).toContain(label)
    }
    flushSync(() => suggestion!.click())
    expect(view.state.doc.toString()).toBe(source.replace("First", "Firsts"))
    flushSync(() => editorBridge.current!.undo())
    expect(view.state.doc.toString()).toBe(source)
    flushSync(() => host.querySelector<HTMLButtonElement>(".spelling-toggle")!.click())
    const off = [...host.querySelectorAll<HTMLButtonElement>(".spelling-popup button")].find(item => item.textContent === t("spellOff"))
    flushSync(() => off!.click())
    expect(useWorkspace.getState().spellcheck).toBe(false)
    expect(host.querySelector(".cm-spelling")).toBeNull()
  } finally {
    useDictionary.setState({ language: "", languages: [] })
    localStorage.removeItem("vialo.spelling.language")
  }
})

function stageSecondSection() {
  const outline = host.querySelectorAll<HTMLButtonElement>(".outline-item")
  flushSync(() => outline[1].click())
  expect(editorBridge.current!.view!.state.selection.main.head).toBe(source.indexOf("Same\n===="))
  flushSync(() => host.querySelectorAll<HTMLButtonElement>(".outline-ai")[1].click())
}

function submitPolish() {
  flushSync(() => button("aiPolishDefault").click())
  expect(handlers).toHaveLength(0)
  flushSync(() => host.querySelector<HTMLButtonElement>(".ai-composer-actions .primary")!.click())
}

function generate(result = "Improved **second**") {
  submitPolish()
  flushSync(() => {
    handlers.at(-1)!.onChunk(result)
    handlers.at(-1)!.onDone()
  })
}

it("locates a duplicate in the split view, stages its own body, compares Markdown, and undoes one confirmed edit", async () => {
  stageSecondSection()
  await vi.waitFor(() => expect(scrolled).toContain("same-1"))
  await vi.waitFor(() => expect(host.querySelector(".ai-chapter")?.textContent).toContain("first"))
  expect(host.querySelector(".ai-context-hint")?.textContent).toContain("8–8")
  await vi.waitFor(() => expect(document.activeElement).toBe(button("aiPolishDefault")))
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
  submitPolish()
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
  submitPolish()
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
  expect(actions[0].dataset.tip).toBe(t("aiSectionEmpty"))
  expect(actions[1].dataset.tip).toBe(t("aiSectionTooLong"))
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

it("expands replace from the find bar without resetting the current match", () => {
  const view = editorBridge.current!.view!
  const from = source.indexOf("Same")
  flushSync(() => view.dispatch({ selection: { anchor: from, head: from + 4 } }))
  flushSync(() => useWorkspace.getState().setFind(true, false))
  const toggle = host.querySelector<HTMLButtonElement>(".find-replace-toggle")!
  expect(toggle.getAttribute("aria-expanded")).toBe("false")
  flushSync(() => toggle.click())
  const input = host.querySelector<HTMLInputElement>(".find-replace-row input")!
  expect(document.activeElement).toBe(input)
  expect(host.querySelector<HTMLInputElement>("#vialo-find")!.value).toBe("Same")
  flushSync(() => input.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "Enter", isComposing: true })))
  expect(host.querySelector(".find-count")!.textContent).toBe("1/2")
  flushSync(() => input.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "Enter" })))
  expect(host.querySelector(".find-count")!.textContent).toBe("1/1")
  flushSync(() => toggle.click())
  expect(host.querySelector(".find-replace-row")).toBeNull()
})

it("finds selected text, refocuses, navigates backwards and clamps after replacing", () => {
  const view = editorBridge.current!.view!
  const from = source.indexOf("Same")
  flushSync(() => view.dispatch({ selection: { anchor: from, head: from + 4 } }))
  flushSync(() => useWorkspace.getState().setFind(true, true))
  const input = host.querySelector<HTMLInputElement>("#vialo-find")!
  expect(input.value).toBe("Same")
  input.blur()
  flushSync(() => useWorkspace.getState().setFind(true, true))
  expect(document.activeElement).toBe(input)
  expect(input.selectionEnd).toBe(4)
  flushSync(() => input.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "Enter", shiftKey: true })))
  const count = host.querySelector(".find-count")!
  expect(count.textContent).toBe("2/2")
  const replace = [...host.querySelectorAll<HTMLButtonElement>(".findbar button")]
    .find(item => item.textContent === t("replaceOne"))!
  flushSync(() => useWorkspace.getState().setReadOnlyMode(true))
  expect(replace.disabled).toBe(true)
  flushSync(() => useWorkspace.getState().setReadOnlyMode(false))
  expect(replace.disabled).toBe(false)
  flushSync(() => replace.click())
  expect(count.textContent).toBe("1/1")
  flushSync(() => replace.click())
  expect(replace.disabled).toBe(true)
})

it("retains the global query and distinguishes search errors from no hits", async () => {
  vi.spyOn(api, "searchNotes").mockRejectedValueOnce(new Error("offline")).mockResolvedValue([])
  flushSync(() => useWorkspace.setState({ root: "C:/notes", sidebarMode: "search", searchQuery: "Same" }))
  await vi.waitFor(() => expect(host.querySelector(".search-panel [role=alert]")?.textContent).toBe(t("searchFailed")))
  expect(host.querySelector(".search-hits")?.textContent).toBe("")
  flushSync(() => useWorkspace.getState().setSidebarMode("outline"))
  flushSync(() => useWorkspace.getState().setSidebarMode("search"))
  expect(host.querySelector<HTMLInputElement>(".search-input")?.value).toBe("Same")
  await vi.waitFor(() => expect(host.querySelector(".search-hits")?.textContent).toBe(t("searchNoHits")))
  flushSync(() => useWorkspace.getState().setRoot("C:/other"))
  expect(useWorkspace.getState().searchQuery).toBe("")
})

it("keeps the window pin accessible with no open files and reflects native failures", async () => {
  const toggle = vi.spyOn(api, "setAlwaysOnTop").mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error())
  const pin = host.querySelector<HTMLButtonElement>(`.menubar .icon-button[aria-label="${t("pinWindow")}"]`)!
  await vi.waitFor(() => expect(pin.disabled).toBe(false))
  expect(getComputedStyle(pin).backgroundColor).toBe("rgba(0, 0, 0, 0)")
  pin.click()
  await vi.waitFor(() => expect(pin.getAttribute("aria-pressed")).toBe("true"))
  flushSync(() => useWorkspace.setState({ activeId: null, tabs: [] }))
  expect(pin.isConnected).toBe(true)
  expect(getComputedStyle(pin).backgroundColor).toBe("rgba(0, 0, 0, 0)")
  expect(pin.style.color).toBe("var(--accent)")
  pin.click()
  await vi.waitFor(() => expect(useWorkspace.getState().toast).toBe(t("commandFailed")))
  expect(pin.getAttribute("aria-pressed")).toBe("true")
  expect(toggle.mock.calls).toEqual([[true], [false]])
})

it.each(["tree", "list"] as const)("creates entries at the root from blank space in %s view", async filesView => {
  const root = "C:/notes"
  const folder = filesView === "tree"
  vi.spyOn(api, "listDir").mockResolvedValue([])
  const create = vi.spyOn(api, "createEntry").mockResolvedValue(root + "/example")
  flushSync(() => useWorkspace.setState({
    root, filesView, sidebarMode: "files", tree: { name: "notes", path: root, isDir: true, children: [] },
  }))
  const area = host.querySelector(".tree-wrap")!
  flushSync(() => area.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })))
  const buttons = [...host.querySelectorAll<HTMLButtonElement>(".sidebar .menu.is-open button")]
  const createItems = buttons.filter(button => button.classList.contains("new-file-item"))
  expect(createItems.map(button => button.firstElementChild?.textContent)).toEqual([t("newFile"), t("newTxt")])
  expect(createItems.map(button => button.querySelector(".file-format-label")?.textContent)).toEqual(["Markdown", "TXT"])
  expect(host.querySelector(".sidebar .menu.is-open .danger")).toBeNull()
  flushSync(() => (folder ? buttons.find(button => button.textContent === t("newFolder"))! : createItems[0]).click())
  const dialog = useWorkspace.getState().dialog!
  expect(dialog.title).toBe(t(folder ? "newFolderPrompt" : "newFilePrompt"))
  dialog.resolve({ action: "ok", value: "example" })
  await vi.waitFor(() => expect(create).toHaveBeenCalledWith(root, "example", folder))
})

it("navigates the tree by keyboard and requires confirmation before deleting", async () => {
  const dir = { name: "notes", path: "C:/notes", isDir: true, children: null }
  const file = { name: "first.md", path: "C:/notes/first.md", isDir: false }
  const list = vi.spyOn(api, "listDir").mockResolvedValue([file])
  const remove = vi.spyOn(api, "deletePath")
  flushSync(() => useWorkspace.setState({
    root: "C:/", tree: { name: "C:", path: "C:/", isDir: true, children: [dir] }, sidebarMode: "files",
  }))
  await vi.waitFor(() => expect(host.querySelectorAll(".tree-main")).toHaveLength(2))
  expect(list).toHaveBeenCalledWith(dir.path)
  const [folder, note] = host.querySelectorAll<HTMLButtonElement>(".tree-main")
  const press = (key: string) => flushSync(() => document.activeElement!.dispatchEvent(
    new KeyboardEvent("keydown", { bubbles: true, key }),
  ))
  folder.focus()
  press("ArrowRight")
  expect(document.activeElement).toBe(note)
  press("ArrowLeft")
  expect(document.activeElement).toBe(folder)
  press("ArrowLeft")
  expect(folder.getAttribute("aria-expanded")).toBe("false")
  press("ArrowRight")
  press("End")
  press("Delete")
  expect(useWorkspace.getState().dialog?.body).toContain(file.path)
  expect(remove).not.toHaveBeenCalled()
  press("Escape")
  expect(document.activeElement).toBe(host.querySelectorAll(".tree-main")[1])
})

it("restores recent hits immediately and clears them on a different query", async () => {
  const hit = { path: "C:/notes/first.md", line: 1, text: "Same and SAME" }
  vi.spyOn(api, "searchNotes").mockResolvedValue([hit])
  flushSync(() => useWorkspace.setState({ root: "C:/notes", sidebarMode: "search", searchQuery: "Same" }))
  await vi.waitFor(() => expect(host.querySelector(".search-hit")).toBeTruthy())
  expect([...host.querySelectorAll(".search-snippet mark")].map(mark => mark.textContent)).toEqual(["Same", "SAME"])
  const marks = () => host.querySelectorAll(".cm-editor .find-match")
  expect(marks()).toHaveLength(2)
  flushSync(() => useWorkspace.getState().setActive(otherId))
  expect(marks()).toHaveLength(0)
  flushSync(() => useWorkspace.getState().setActive(firstId))
  expect(marks()).toHaveLength(2)
  flushSync(() => useWorkspace.getState().setFind(true))
  expect(marks()).toHaveLength(0)
  flushSync(() => useWorkspace.getState().setFind(false))
  expect(marks()).toHaveLength(2)
  flushSync(() => useWorkspace.getState().setSidebarMode("outline"))
  expect(marks()).toHaveLength(0)
  flushSync(() => useWorkspace.getState().setSidebarMode("search"))
  expect(host.querySelector(".search-hit")).toBeTruthy()
  flushSync(() => useWorkspace.setState({ searchQuery: "other" }))
  expect(host.querySelector(".search-hit")).toBeNull()
  expect(marks()).toHaveLength(0)
})

it("navigates the tab context menu and returns focus without closing the find bar", () => {
  flushSync(() => useWorkspace.getState().setFind(true))
  const opener = host.querySelector<HTMLButtonElement>(".tab-name")!
  opener.focus()
  flushSync(() => opener.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true })))
  const menu = host.querySelector(".menu.is-open")!
  expect(document.activeElement).toBe(menu)
  const press = (key: string) => flushSync(() => document.activeElement!.dispatchEvent(
    new KeyboardEvent("keydown", { bubbles: true, key }),
  ))
  press("ArrowDown")
  expect(document.activeElement?.textContent).toBe(t("close"))
  press("ArrowDown")
  expect(document.activeElement?.textContent).toBe(t("copyPath"))
  press("Escape")
  expect(document.activeElement).toBe(opener)
  expect(useWorkspace.getState().findOpen).toBe(true)
})

it("navigates visible outline headings and folds without jumping into the editor", () => {
  const items = () => host.querySelectorAll<HTMLButtonElement>(".outline-item")
  const press = (key: string) => flushSync(() => document.activeElement!.dispatchEvent(
    new KeyboardEvent("keydown", { bubbles: true, key }),
  ))
  items()[0].focus()
  press("ArrowDown")
  expect(document.activeElement).toBe(items()[1])
  press("ArrowRight")
  expect(document.activeElement).toBe(items()[2])
  press("ArrowLeft")
  expect(document.activeElement).toBe(items()[1])
  press("ArrowLeft")
  expect(items()).toHaveLength(2)
  press("ArrowRight")
  expect(items()).toHaveLength(3)
  press("End")
  expect(document.activeElement).toBe(items()[2])
  press("Home")
  expect(document.activeElement).toBe(items()[0])
})

it("remembers outline folds per open document", () => {
  const fold = host.querySelector<HTMLButtonElement>(".outline-twist")!
  flushSync(() => fold.click())
  expect(host.querySelectorAll(".outline-item")).toHaveLength(2)
  flushSync(() => useWorkspace.getState().setActive(otherId))
  expect(host.querySelectorAll(".outline-item")).toHaveLength(1)
  flushSync(() => useWorkspace.getState().setActive(firstId))
  expect(host.querySelector(".outline-twist")?.getAttribute("aria-expanded")).toBe("false")
  expect(host.querySelectorAll(".outline-item")).toHaveLength(2)
})

it("restores only typed instructions on failure and preserves edits on retry", async () => {
  useAiSession.setState({ input: "  draft question  ", mode: "chat", contextMode: "none" })
  await useAiSession.getState().send(editorSnapshot())
  expect(useAiSession.getState().input).toBe("")
  handlers[0].onError("offline")
  expect(useAiSession.getState().input).toBe("  draft question  ")
  useAiSession.getState().setInput("next question")
  await useAiSession.getState().retry()
  handlers[1].onError("offline")
  expect(useAiSession.getState().input).toBe("next question")
  expect(useAiSession.getState().messages).toEqual([])
})

it("pauses streaming scroll while reading and resumes at the end", async () => {
  useAiSession.setState({ input: "hello", mode: "chat", contextMode: "none" })
  flushSync(() => useWorkspace.getState().setAiPanelOpen(true))
  await vi.waitFor(() => expect(host.querySelector(".ai-thread")).toBeTruthy())
  const thread = host.querySelector<HTMLElement>(".ai-thread")!
  Object.defineProperties(thread, { scrollHeight: { value: 600 }, clientHeight: { value: 200 } })
  flushSync(() => void useAiSession.getState().send(editorSnapshot()))
  thread.scrollTop = 50
  thread.dispatchEvent(new Event("scroll"))
  flushSync(() => handlers[0].onChunk("one"))
  expect(thread.scrollTop).toBe(50)
  thread.scrollTop = 400
  thread.dispatchEvent(new Event("scroll"))
  flushSync(() => handlers[0].onChunk("two"))
  await vi.waitFor(() => expect(thread.scrollTop).toBe(600))
  flushSync(() => handlers[0].onDone())
})

it("moves between top menus and returns focus on Escape", () => {
  const [file, edit] = host.querySelectorAll<HTMLButtonElement>(".menubar-item > button")
  flushSync(() => file.click())
  const key = (key: string) => flushSync(() => window.dispatchEvent(new KeyboardEvent("keydown", { key })))
  key("ArrowDown")
  expect(document.activeElement).toBe(host.querySelector(".menubar-dropdown button"))
  key("ArrowRight")
  expect(edit.getAttribute("aria-expanded")).toBe("true")
  key("Escape")
  expect(document.activeElement).toBe(edit)
  expect(host.querySelector(".menubar-dropdown")).toBeNull()
})

it("activates a palette directly from the theme menu and restores system mode", () => {
  const trigger = [...host.querySelectorAll<HTMLButtonElement>(".menubar-item > button")]
    .find(button => button.textContent?.startsWith(t("menuTheme")))!
  const open = () => flushSync(() => trigger.click())
  open()
  expect(host.querySelectorAll(".menu-swatch")).toHaveLength(6)
  flushSync(() => host.querySelector<HTMLElement>('.menu-swatch[data-palette="ocean"]')!.click())
  expect(document.documentElement.dataset.palette).toBe("ocean")
  expect(host.querySelector(".menubar-dropdown")).toBeNull()
  open()
  expect(host.querySelector(".menubar-dropdown .is-checked")?.textContent).toContain(t("palette_ocean"))
  flushSync(() => host.querySelector<HTMLButtonElement>(".menubar-dropdown button")!.click())
  expect(useWorkspace.getState().theme).toBe("system")
  expect(useWorkspace.getState().palettes.dark).toBe("ocean")
})

it("locates settings without moving focus until Enter", async () => {
  flushSync(() => useWorkspace.getState().setSettingsOpen(true, "file"))
  await vi.waitFor(() => expect(host.querySelector(".settings-search input")).toBeTruthy())
  const input = host.querySelector<HTMLInputElement>(".settings-search input")!
  input.focus()
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!
  setter.call(input, t("lineHeight"))
  flushSync(() => input.dispatchEvent(new Event("input", { bubbles: true })))
  await vi.waitFor(() => expect(useWorkspace.getState().settingsSection).toBe("appearance"))
  expect(document.activeElement).toBe(input)
  input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))
  expect(document.activeElement?.closest(".settings-row")?.textContent).toContain(t("lineHeight"))
})

it("restores individual changes without touching the editor before confirmation", () => {
  stageSecondSection()
  generate("Second version  ")
  flushSync(() => button("aiChanges").click())
  expect(host.querySelector(".ai-review ins")?.textContent).toContain("version")
  flushSync(() => button("aiRestore").click())
  expect(useAiSession.getState().draft).toBe("Second  ")
  expect(documents.get(firstId)?.text).toBe(source)
})

it("does not forward previous chat turns to another article", async () => {
  useAiSession.setState({ mode: "chat", contextMode: "none", input: "secret" })
  await useAiSession.getState().send(editorSnapshot())
  handlers[0].onChunk("private response")
  handlers[0].onDone()
  flushSync(() => useWorkspace.setState({ activeId: otherId }))
  await useAiSession.getState().send({ ...editorSnapshot(), prompt: "next" })
  expect(stream.start.mock.calls[1][0].map(item => item.content).join(" ")).not.toMatch(/secret|private response/)
  handlers[1].onChunk("ok")
  handlers[1].onDone()
  flushSync(() => useWorkspace.setState({ activeId: firstId }))
  await useAiSession.getState().send({ ...editorSnapshot(), prompt: "follow up" })
  const turns = stream.start.mock.calls[2][0].slice(1).map(item => item.content)
  expect(turns).toEqual(["secret", "private response", "follow up"])
  handlers[2].onChunk("answer")
  handlers[2].onDone()
})

it("never silently sends a document for an empty selection", async () => {
  useAiSession.setState({ mode: "write", contextMode: "selection", input: "write" })
  await useAiSession.getState().send(editorSnapshot())
  expect(stream.start).not.toHaveBeenCalled()
})

it("reviews an inline edit and accepts it only on explicit Tab", () => {
  const view = editorBridge.current!.view!
  const from = source.indexOf("Second")
  flushSync(() => view.dispatch({ selection: { anchor: from, head: from + 6 } }))
  vi.spyOn(view, "coordsAtPos").mockReturnValue(new DOMRect(30, 30, 12, 12))
  flushSync(() => window.dispatchEvent(new Event("vialo-inline-ai")))
  const input = host.querySelector<HTMLTextAreaElement>(".ai-inline textarea")!
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!
  setter.call(input, "revise")
  flushSync(() => input.dispatchEvent(new Event("input", { bubbles: true })))
  const key = (key: string, isComposing = false) => flushSync(() =>
    input.dispatchEvent(new KeyboardEvent("keydown", { key, isComposing, bubbles: true, cancelable: true })))
  key("Enter", true)
  expect(stream.start).not.toHaveBeenCalled()
  key("Enter")
  flushSync(() => {
    handlers[0].onChunk("Updated")
    handlers[0].onDone()
  })
  expect(documents.get(firstId)?.text).toBe(source)
  key("Tab")
  expect(documents.get(firstId)?.text).toBe(source.replace("Second", "Updated"))
  flushSync(() => editorBridge.current!.undo())
  expect(documents.get(firstId)?.text).toBe(source)
})

it("navigates slash commands without sending or stealing IME keys", async () => {
  useAiSession.setState({ mode: "chat", contextMode: "none" })
  flushSync(() => useWorkspace.getState().setAiPanelOpen(true))
  await vi.waitFor(() => expect(host.querySelector(".ai-composer textarea")).toBeTruthy())
  const box = host.querySelector<HTMLTextAreaElement>(".ai-composer textarea")!
  box.focus()
  const type = (value: string) => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(box, value)
    flushSync(() => box.dispatchEvent(new Event("input", { bubbles: true })))
  }
  const press = (key: string, isComposing = false) => flushSync(() =>
    box.dispatchEvent(new KeyboardEvent("keydown", { key, isComposing, bubbles: true, cancelable: true })))
  const trigger = host.querySelector<HTMLButtonElement>(".ai-tool-trigger")!
  type("draft")
  flushSync(() => trigger.click())
  expect(host.querySelectorAll(".ai-slash-actions button")).toHaveLength(6)
  expect(box.value).toBe("draft")
  press("ArrowDown")
  expect(box.getAttribute("aria-activedescendant")).toBe("aiTitles")
  flushSync(() => trigger.click())
  expect(host.querySelector(".ai-slash-actions")).toBeNull()
  expect(box.value).toBe("draft")
  type("/")
  expect(box.getAttribute("aria-activedescendant")).toBe("aiSummary")
  press("ArrowUp")
  expect(box.getAttribute("aria-activedescendant")).toBe("aiTranslate")
  press("ArrowDown", true)
  press("Enter", true)
  expect(box.getAttribute("aria-activedescendant")).toBe("aiTranslate")
  press("ArrowDown")
  press("ArrowDown")
  press("Enter")
  expect(box.value).toBe(t("aiTitles"))
  expect(document.activeElement).toBe(box)
  type("/" + t("aiCheck"))
  expect(host.querySelectorAll(".ai-slash-actions button")).toHaveLength(1)
  press("Escape")
  expect(host.querySelector(".ai-slash-actions")).toBeNull()
  type("/" + t("aiTranslate"))
  press("Enter")
  expect(host.querySelector(".translation-tag")).toBeTruthy()
  expect(box.value).toBeTruthy()
  type("")
  press("Enter")
  type("ไทย")
  press("Enter", true)
  expect(stream.start).not.toHaveBeenCalled()
  press("Enter")
  expect(stream.start).toHaveBeenCalledTimes(1)
  expect(stream.start.mock.calls[0][0].at(-1)?.content).toContain("ไทย")
  expect(host.querySelector(".translation-tag")).toBeNull()
})

it("uses only confirmed references for the request without attaching the open draft", async () => {
  useAiSession.getState().setMode("chat")
  useAiSession.getState().setContextMode("document")
  await useAiSession.getState().send({ ...editorSnapshot(), prompt:"Review notes", reviewedReferences:"### first.md\nConfirmed excerpt" })
  const sent = stream.start.mock.calls[0][0]
  expect(sent).toHaveLength(2)
  expect(sent[1].content).toContain("Confirmed excerpt")
  expect(sent[1].content).not.toContain("Child body")
  expect(sent[1].content).not.toContain(source)
})

it("translates only selected text without touching the AI conversation", async () => {
  try {
    expect(translationTarget()).toBe(systemLanguage())
    saveTranslationLanguage("日本語")
    flushSync(() => root.render(createElement(TranslationCard, { text: "quiet", close: vi.fn() })))
    await vi.waitFor(() => expect(stream.start).toHaveBeenCalledTimes(1))
    const messages = stream.start.mock.calls[0][0]
    expect(messages[0].content).toContain("日本語")
    expect(messages[1].content).toBe("quiet")
    flushSync(() => { handlers[0].onChunk("静かな"); handlers[0].onDone() })
    expect(host.querySelector(".translation-result")?.textContent).toBe("静かな")
    expect(useAiSession.getState().messages).toHaveLength(0)
    saveTranslationLanguage("")
    expect(translationTarget()).toBe("")
  } finally {
    saveTranslationLanguage(null)
  }
})

it("opens the selection card, edits a temporary target and dismisses with Escape", async () => {
  const view = editorBridge.current!.view!
  vi.spyOn(view.scrollDOM, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 700, 500))
  vi.spyOn(view, "coordsAtPos").mockReturnValue(new DOMRect(80, 200, 10, 20))
  saveTranslationLanguage("")
  try {
    flushSync(() => {
      view.focus()
      view.dispatch({ selection: { anchor: 2, head: 6 } })
    })
    const translate = () => [...host.querySelectorAll<HTMLButtonElement>(".selection-ai-bar button")]
      .find(item => item.textContent === t("aiTranslate"))
    await vi.waitFor(() => expect(translate()).toBeTruthy())
    flushSync(() => translate()!.click())
    await vi.waitFor(() => expect(host.querySelector(".translation-card input")).toBeTruthy())
    const field = host.querySelector<HTMLInputElement>(".translation-card input")!
    expect(field.value).toBe("")
    expect(stream.start).not.toHaveBeenCalled()
    flushSync(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, "Español")
      field.dispatchEvent(new Event("input", { bubbles: true }))
    })
    flushSync(() => field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })))
    await vi.waitFor(() => expect(stream.start).toHaveBeenCalledTimes(1))
    expect(stream.start.mock.calls[0][0][1].content).toBe("Same")
    expect(stream.start.mock.calls[0][0][0].content).toContain("Español")
    expect(translationTarget()).toBe("")
    flushSync(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })))
    expect(host.querySelector(".translation-card")).toBeNull()
    expect(stream.cancel).toHaveBeenCalled()
  } finally {
    saveTranslationLanguage(null)
  }
})
