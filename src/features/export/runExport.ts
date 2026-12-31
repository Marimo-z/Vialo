import { useGeneral } from "../settings/general"
import { pandocPictures } from "../editor/bodyImages"
import { readFrontMatter } from "../editor/frontmatter"
import { invoke } from "@tauri-apps/api/core"
import { errorMessage, type ExportResult } from "../../shared/api"
import { documents } from "../../shared/docs"
import { t } from "../../shared/i18n"
import { noteTitle, parentDir } from "../../shared/lib/paths"
import { isPlain } from "../../shared/textFiles"
import { askDialog, useWorkspace } from "../workspace/store"
import { exportActive } from "../workspace/workspace"
import { afterExport, optionsFor, type Format } from "./formats"
import { exportActivePdf, exportPng } from "./pdfAction"

export type Tool = { path: string; version: string }
export function pandoc(action = "detect") {
  return invoke<Tool | null>("pandoc_tool", { action })
}
async function ensureTool() {
  const current = await pandoc()
  if (current) return current
  const answer = await askDialog({
    title: t("expMissing"), body: "Pandoc 3.8.3 · GitHub · Windows x64",
    actions: [
      { id: "cancel", label: t("cancel"), tone: "ghost" },
      { id: "choose", label: t("expChoose"), tone: "ghost" },
      { id: "download", label: t("expDownload"), tone: "primary" },
    ],
  })
  if (!["choose","download"].includes(answer.action)) return null
  useWorkspace.getState().setToast(t("expBusy"))
  return pandoc(answer.action)
}

let converting = false
export async function runExport(id: Format) {
  if (converting) return
  if (id === "pdf") return exportActivePdf()
  if (id === "png") return exportPng()
  if (id === "html" || id === "bare") return exportActive(id === "bare")
  const state = useWorkspace.getState()
  const tab = state.tabs.find(item => item.id === state.activeId)
  const doc = tab && documents.get(tab.id)
  const path = tab?.path ?? tab?.recoveredFrom ?? null
  if (!doc || isPlain(path)) return
  const markdown = readFrontMatter(doc.text)?.body ?? doc.text
  converting = true
  try {
    if (!await ensureTool()) return
    state.setToast(t("expBusy"))
    const result = await invoke<{ file: ExportResult; warning: boolean } | null>("convert_document", {
      request: { format: id, markdown: pandocPictures(markdown), title: noteTitle(path, t("untitled")),
        directory: path ? parentDir(path) : state.root, options: optionsFor(id), after: afterExport(id, state.openExportFolder) },
    })
    if (result && (result.file.revealFailed || result.warning || useGeneral.getState().exportFeedback)) state.setToast(result.file.revealFailed ? t("exportRevealFailed") + " · " + result.file.path
      : t("exportDone") + (result.warning ? " · " + t("expLoss") : ""))
  } catch (e) {
    state.setToast(t("commandFailed") + " · " + errorMessage(e))
  } finally {
    if (useWorkspace.getState().toast === t("expBusy")) state.setToast(null)
    converting = false
  }
}
