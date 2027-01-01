import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { checkForUpdates } from "./update"

const { availableUpdate, askDialog, openExternal, setToast, downloadUpdate, finishUpdate, installPreparedUpdate } = vi.hoisted(() => ({
  downloadUpdate: vi.fn(),
  finishUpdate: vi.fn(),
  installPreparedUpdate: vi.fn(),
  availableUpdate: vi.fn(),
  askDialog: vi.fn(),
  openExternal: vi.fn(),
  setToast: vi.fn(),
}))

vi.mock("../shared/api", () => ({ api: { availableUpdate, openExternal, downloadUpdate, finishUpdate } }))
vi.mock("../features/workspace/workspace", () => ({ installPreparedUpdate }))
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
    vi.unstubAllEnvs()
  })

  it("keeps Windows ARM downloads manual", async () => {
    vi.stubEnv("TAURI_ENV_ARCH", "aarch64")
    vi.stubGlobal("navigator", { platform: "Win32" })
    availableUpdate.mockResolvedValue("v1.8.0")
    askDialog.mockResolvedValue({ action: "later" })
    await checkForUpdates()
    expect(askDialog.mock.calls[0][0].actions.map((item: { id: string }) => item.id)).toEqual(["later", "open"])
  })

  it("waits for confirmation before preparing to quit after a verified download", async () => {
    vi.stubGlobal("navigator", { platform: "Win32" })
    availableUpdate.mockResolvedValue("v1.8.0")
    askDialog.mockResolvedValueOnce({ action: "upgrade" }).mockResolvedValueOnce({ action: "install" })
    downloadUpdate.mockImplementation(async (_, progress) => {
      expect(installPreparedUpdate).not.toHaveBeenCalled()
      progress(50)
    })
    await Promise.all([checkForUpdates(), checkForUpdates()])
    expect(downloadUpdate).toHaveBeenCalledTimes(1)
    expect(setToast).toHaveBeenCalledWith("updateDownloading 50%")
    expect(installPreparedUpdate).toHaveBeenCalledOnce()
    expect(openExternal).not.toHaveBeenCalled()
  })

  it("releases the installer when the user cancels", async () => {
    vi.stubGlobal("navigator", { platform: "Win32" })
    availableUpdate.mockResolvedValue("v1.8.0")
    askDialog.mockResolvedValueOnce({ action: "upgrade" }).mockResolvedValueOnce({ action: "later" })
    await checkForUpdates()
    expect(finishUpdate).toHaveBeenCalledWith(false)
    expect(installPreparedUpdate).not.toHaveBeenCalled()
  })

  it("offers GitHub after verification fails even for startup checks", async () => {
    vi.stubGlobal("navigator", { platform: "Win32" })
    availableUpdate.mockResolvedValue("v1.8.0")
    askDialog.mockResolvedValueOnce({ action: "upgrade" }).mockResolvedValueOnce({ action: "open" })
    downloadUpdate.mockRejectedValue(new Error("invalid signature"))
    await checkForUpdates({ silent: true })
    expect(installPreparedUpdate).not.toHaveBeenCalled()
    expect(openExternal).toHaveBeenCalledWith("https://github.com/Marimo-z/Vialo/releases/tag/v1.8.0")
  })

  it("keeps non-Windows downloads manual", async () => {
    vi.stubGlobal("navigator", { platform: "MacIntel" })
    availableUpdate.mockResolvedValue("v1.8.0")
    askDialog.mockResolvedValue({ action: "later" })
    await checkForUpdates()
    expect(askDialog.mock.calls[0][0].actions.map((item: { id: string }) => item.id)).toEqual(["later", "open"])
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
