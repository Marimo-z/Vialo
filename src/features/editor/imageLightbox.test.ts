/** @vitest-environment jsdom */
import { afterEach, expect, it, vi } from "vitest"
import { openImageLightbox } from "./imageLightbox"

afterEach(() => {
  document.body.replaceChildren()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it("fits the original image, toggles actual size and cleans up on close", () => {
  const disconnect = vi.fn()
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    disconnect = disconnect
  })
  const source = document.createElement("img")
  source.alt = "Original"
  source.width = 120
  source.src = "data:image/png;base64,AAAA"
  const original = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "showModal")
  const show = vi.fn()
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", { configurable: true, value: show })
  try {
    openImageLightbox(source)
    expect(show).toHaveBeenCalledOnce()
    const dialog = document.querySelector("dialog")!
    const stage = dialog.querySelector(".lightbox-stage")!
    const image = dialog.querySelector("img")!
    const percent = dialog.querySelector("output")!
    Object.defineProperties(stage, { clientWidth: { value: 600 }, clientHeight: { value: 500 } })
    Object.defineProperties(image, { naturalWidth: { value: 1200 }, naturalHeight: { value: 800 } })
    image.dispatchEvent(new Event("load"))
    expect(percent.value).toBe("50%")
    expect(image.style.width).toBe("600px")
    image.dispatchEvent(new MouseEvent("dblclick"))
    expect(percent.value).toBe("100%")
    expect(stage.classList.contains("pannable")).toBe(true)
    stage.dispatchEvent(new WheelEvent("wheel", { deltaY: -100 }))
    expect(parseInt(percent.value)).toBeGreaterThan(100)
    dialog.dispatchEvent(new KeyboardEvent("keydown", { key: "0" }))
    expect(percent.value).toBe("50%")
    expect(source.width).toBe(120)
    dialog.dispatchEvent(new Event("close"))
    expect(disconnect).toHaveBeenCalledOnce()
    expect(dialog.isConnected).toBe(false)
  } finally {
    if (original) Object.defineProperty(HTMLDialogElement.prototype, "showModal", original)
    else Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal")
  }
})
