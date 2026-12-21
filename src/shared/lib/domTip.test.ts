// @vitest-environment jsdom
import { expect, it, vi } from "vitest"
import { bindDomTips } from "./domTip"

it("cancels pending tips, ignores removed hosts and only expands clipped names", () => {
  vi.useFakeTimers()
  try {
    bindDomTips()
    const button = document.createElement("button")
    button.dataset.tip = "File path"
    document.body.append(button)
    const hover = () => button.dispatchEvent(new MouseEvent("pointerover", { bubbles: true }))
    const shown = () => document.querySelector<HTMLElement>(".tip-bubble")?.style.display === "block"
    hover()
    button.dispatchEvent(new MouseEvent("pointerout", { bubbles: true, relatedTarget: document.body }))
    vi.advanceTimersByTime(450)
    expect(shown()).toBe(false)
    hover()
    button.remove()
    vi.advanceTimersByTime(450)
    expect(shown()).toBe(false)
    document.body.append(button)
    button.dataset.tipOverflow = ""
    hover()
    vi.advanceTimersByTime(450)
    expect(shown()).toBe(false)
    Object.defineProperty(button, "scrollWidth", { value: 120 })
    hover()
    vi.advanceTimersByTime(450)
    expect(shown()).toBe(true)
    window.dispatchEvent(new Event("scroll"))
    expect(shown()).toBe(false)
    button.remove()
  } finally {
    vi.useRealTimers()
  }
})
