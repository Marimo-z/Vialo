/** @vitest-environment jsdom */
import { flushSync } from "react-dom"
import { createRoot } from "react-dom/client"
import { afterEach, expect, it, vi } from "vitest"
import { api } from "../../shared/api"
import { t } from "../../shared/i18n"
import { useWorkspace } from "../workspace/store"
import { SearchPanel } from "./SearchPanel"

const initial = useWorkspace.getState()
const host = document.createElement("div")
let root: ReturnType<typeof createRoot>

function mount() {
  document.body.append(host)
  root = createRoot(host)
  useWorkspace.setState({
    root: "/notes", searchQuery: "meeting",
    searchOptions: { directory: "work", regex: false, sensitive: false },
    searchCache: { query: "meeting", hits: [1, 2].map(line => ({ line, text: "meeting", path: "/notes/work/a.md" })) },
  })
  flushSync(() => root.render(<SearchPanel />))
  return host.querySelectorAll("input")
}

afterEach(() => {
  root.unmount()
  host.remove()
  useWorkspace.setState(initial)
  vi.restoreAllMocks()
})

function press(key: string, isComposing = false) {
  flushSync(() => document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key, isComposing, bubbles: true })))
}

it("navigates hits and returns to the query without clearing it", () => {
  const [query] = mount()
  const hits = host.querySelectorAll(".search-hit")
  press("ArrowDown", true)
  expect(document.activeElement).toBe(query)
  press("ArrowDown")
  press("ArrowDown")
  expect(document.activeElement).toBe(hits[1])
  press("ArrowUp")
  expect(document.activeElement).toBe(hits[0])
  press("Escape")
  expect(document.activeElement).toBe(query)
  expect(query.value).toBe("meeting")
})

it("clears the directory and keyword independently and restores focus", () => {
  const [query, scope] = mount()
  scope.focus()
  press("Escape")
  expect(scope.value).toBe("")
  expect(query.value).toBe("meeting")
  flushSync(() => host.querySelector<HTMLButtonElement>(".search-field button")!.click())
  expect(query.value).toBe("")
  expect(document.activeElement).toBe(query)
  expect(useWorkspace.getState().searchCache).toBeNull()
})

it("reports a rejected regular expression and discards old matches", async () => {
  vi.spyOn(api, "searchNotes").mockRejectedValue("invalid-pattern")
  mount()
  flushSync(() => host.querySelectorAll<HTMLButtonElement>("[aria-pressed]")[1].click())
  await vi.waitFor(() => expect(host.querySelector("[role=alert]")?.textContent).toBe(t("invalidRegex")))
  expect(host.querySelector(".search-hit")).toBeNull()
})
