/** @vitest-environment jsdom */
import { beforeEach, describe, expect, it, vi } from "vitest"

const exposeImage = vi.fn(async (path: string) => path)
const imageSrc = vi.fn((path: string) => `asset://${path.replace(/\\/g, "/")}`)

vi.mock("../api", () => ({
  api: {
    exposeImage: (path: string) => exposeImage(path),
    imageSrc: (path: string) => imageSrc(path),
  },
}))

describe("imageSrc helpers", () => {
  beforeEach(() => {
    vi.resetModules()
    Object.defineProperty(window, "__TAURI_INTERNALS__", { configurable: true, value: {} })
    exposeImage.mockClear()
    imageSrc.mockClear()
    exposeImage.mockImplementation(async (path: string) => path)
    imageSrc.mockImplementation((path: string) => `asset://${path.replace(/\\/g, "/")}`)
  })

  it("normalizes absolute windows paths before exposing them", async () => {
    const { resolveDisplayImageSrc } = await import("./imageSrc")
    const src = await resolveDisplayImageSrc("C:\\notes", "C:/Work/Project-dev/Vialo/logo.png")
    expect(exposeImage).toHaveBeenCalledWith("C:\\Work\\Project-dev\\Vialo\\logo.png")
    expect(src).toBe("asset://C:/Work/Project-dev/Vialo/logo.png")
  })

  it("resolves relative assets under the note directory", async () => {
    const { resolveDisplayImageSrc } = await import("./imageSrc")
    const src = await resolveDisplayImageSrc("C:\\notes", "assets/img.png")
    expect(exposeImage).toHaveBeenCalledWith("C:\\notes\\assets\\img.png")
    expect(src).toBe("asset://C:/notes/assets/img.png")
  })

  it("keeps remote sources untouched", async () => {
    const { resolveDisplayImageSrc, syncImageSrc } = await import("./imageSrc")
    await expect(resolveDisplayImageSrc("C:\\notes", "https://cdn.example/a.png")).resolves.toBe(
      "https://cdn.example/a.png",
    )
    expect(syncImageSrc("C:\\notes", "data:image/png;base64,aaa")).toBe("data:image/png;base64,aaa")
    expect(exposeImage).not.toHaveBeenCalled()
  })
})
