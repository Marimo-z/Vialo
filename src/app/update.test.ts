import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { checkForUpdates } from "./update"

const { availableUpdate, askDialog, openExternal, setToast } = vi.hoisted(() => ({
  availableUpdate: vi.fn(),
  askDialog: vi.fn(),
  openExternal: vi.fn(),
  setToast: vi.fn(),
}))

vi.mock("../shared/api", () => ({ api: { availableUpdate, openExternal } }))
vi.mock("../shared/i18n", () => ({ t: (key: string) => key === "updateAvailableBody" ? "Version {version}" : key }))
vi.mock("../features/workspace/store", () => ({
  askDialog,
  useWorkspace: { getState: () => ({ setToast }) },
}))

describe("release notifications", () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.stubGlobal("window", { setTimeout: vi.fn() })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("stays quiet at startup when current or offline", async () => {
    availableUpdate.mockResolvedValueOnce(null).mockRejectedValueOnce(new Error("offline"))
    await checkForUpdates({ silent: true })
    await checkForUpdates({ silent: true })
    expect(setToast).not.toHaveBeenCalled()
    expect(askDialog).not.toHaveBeenCalled()
  })

  it("distinguishes manual check failures from an up-to-date result", async () => {
    availableUpdate.mockResolvedValueOnce(null).mockRejectedValueOnce(new Error("offline"))
    await checkForUpdates()
    expect(setToast).toHaveBeenLastCalledWith("updateLatest")
    await checkForUpdates()
    expect(setToast).toHaveBeenLastCalledWith("updateCheckFailed")
  })

  it("opens the exact release page only when the user chooses it", async () => {
    availableUpdate.mockResolvedValue("v1.4.0")
    askDialog.mockResolvedValueOnce({ action: "later" }).mockResolvedValueOnce({ action: "open" })
    await checkForUpdates({ silent: true })
    expect(askDialog).toHaveBeenCalledWith(expect.objectContaining({ body: "Version 1.4.0" }))
    expect(openExternal).not.toHaveBeenCalled()
    await checkForUpdates()
    expect(openExternal).toHaveBeenCalledWith("https://github.com/Marimo-z/Vialo/releases/tag/v1.4.0")
  })
})
