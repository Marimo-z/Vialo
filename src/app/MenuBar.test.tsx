/** @vitest-environment jsdom */
import { flushSync } from "react-dom"
import { createRoot } from "react-dom/client"
import { expect, it, vi } from "vitest"
import { api } from "../shared/api"
import { t } from "../shared/i18n"
import { MenuBar } from "./MenuBar"
import { runWindowAction } from "./windowActions"

it("keeps the full screen control beside pin in sync with window actions and native changes", async () => {
  let fullscreen = false
  vi.spyOn(api, "isFullscreen").mockImplementation(async () => fullscreen)
  vi.spyOn(api, "toggleFullscreen").mockImplementation(async () => { fullscreen = !fullscreen })
  vi.spyOn(api, "isAlwaysOnTop").mockResolvedValue(false)
  const host = document.body.appendChild(document.createElement("div"))
  const root = createRoot(host)
  try {
    flushSync(() => root.render(<MenuBar />))
    const [toggle, pin] = host.querySelectorAll<HTMLButtonElement>(".menubar > button")
    expect(toggle.getAttribute("aria-label")).toBe(t("enterFullscreen"))
    expect(pin.getAttribute("aria-label")).toBe(t("pinWindow"))
    toggle.click()
    await vi.waitFor(() => expect(toggle.getAttribute("aria-label")).toBe(t("exitFullscreen")))
    toggle.click()
    await vi.waitFor(() => expect(toggle.getAttribute("aria-pressed")).toBe("false"))
    await runWindowAction("toggleFullscreen")
    await vi.waitFor(() => expect(toggle.getAttribute("aria-pressed")).toBe("true"))
    fullscreen = false
    window.dispatchEvent(new Event("resize"))
    await vi.waitFor(() => expect(toggle.getAttribute("aria-pressed")).toBe("false"))
    expect(pin.getAttribute("aria-pressed")).toBe("false")
  } finally {
    root.unmount()
    host.remove()
    vi.restoreAllMocks()
  }
})
