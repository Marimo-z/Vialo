/** @vitest-environment jsdom */
import { EditorView } from "@codemirror/view"
import { expect, it, vi } from "vitest"
import { stableScrollbar } from "./stableScrollbar"

it("holds the thumb size during virtual measurements, supports dragging and resets on real edits", () => {
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    unobserve() {}
    disconnect() {}
  })
  const view = new EditorView({ parent: document.body, extensions: [stableScrollbar] })
  try {
    const scroller = view.scrollDOM
    const rail = view.dom.querySelector<HTMLElement>(".editor-scroll-rail")!
    const range = rail.firstElementChild as HTMLElement
    let height = 3000
    Object.defineProperties(scroller, {
      clientHeight: { value: 600 }, scrollHeight: { get: () => height },
    })
    const scroll = (top: number) => {
      scroller.scrollTop = top
      scroller.dispatchEvent(new Event("scroll"))
    }
    scroll(0)
    scroll(900)
    expect(rail.scrollTop).toBe(900)
    height = 4300
    scroll(950)
    expect(rail.scrollTop).toBeGreaterThan(900)
    expect(range.style.height).toBe("3000px")
    rail.scrollTop = 2400
    scroll(1000) // stale editor frame before the native drag event
    expect(rail.scrollTop).toBe(2400)
    rail.dispatchEvent(new Event("scroll"))
    expect(scroller.scrollTop).toBe(3700)
    rail.scrollTop = 0
    rail.dispatchEvent(new Event("scroll"))
    expect(scroller.scrollTop).toBe(0)
    view.dispatch({ changes: { from: 0, insert: "new line" } })
    scroll(10)
    expect(range.style.height).toBe("4300px")
    height = 600
    scroll(0)
    expect(rail.hidden).toBe(true)
  } finally {
    view.destroy()
    vi.unstubAllGlobals()
  }
})
