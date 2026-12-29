import { pdfPreferences } from "./pdfPreferences"
import { isPlain } from "../../shared/textFiles"
import { api, errorMessage } from "../../shared/api"
import { documents } from "../../shared/docs"
import { explainError, t } from "../../shared/i18n"
import { localImageTarget } from "../../shared/lib/noteResources"
import { joinUnder, noteTitle, parentDir } from "../../shared/lib/paths"
import { askDialog, useWorkspace } from "../workspace/store"

// Hand only the decoded filesystem path to the native bridge. Query strings and
// SVG fragments belong on the final URL, not in the filename passed to Rust.
export async function resolvePdfImage(noteDir: string, src: string): Promise<string> {
  const target = localImageTarget(src, false)
  if (!target) return src.startsWith("//") ? `https:${src}` : src
  const path = /^(?:[a-z]:\/|\/)/i.test(target.source)
    ? target.source
    : noteDir && joinUnder(noteDir, target.source)
  if (!path) throw new Error(src)
  return api.imageSrc(await api.exposeImage(path)) + target.suffix
}

export function exportActivePdf() { return outputActive(true) }
export function printActive() { return outputActive(false) }

async function outputActive(direct: boolean) {
  const state = useWorkspace.getState()
  const tab = state.tabs.find(({ id }) => id === state.activeId)
  const doc = tab && documents.get(tab.id)
  if (!tab || !doc || isPlain(tab.path ?? tab.recoveredFrom)) return
  const sourcePath = tab.path ?? tab.recoveredFrom ?? null
  const noteDir = sourcePath ? parentDir(sourcePath) : state.root ?? ""
  const title = noteTitle(sourcePath, t("untitled"))
  const prefs = pdfPreferences()
  const hint = t(direct ? "pdfPreparing" : "pdfPrintHint")
  state.setToast(hint)
  try {
    const markdown = doc.text
    const [{ printMarkdown }, { workspaceRenderOptions }] = await Promise.all([import("./pdf"), import("./markdown")])
    await printMarkdown({
      markdown,
      title,
      typography: direct ? prefs : state,
      preview: direct ? async update => {
        const { previewPdf } = await import("./PdfPreview")
        state.setToast(null)
        const destination = await previewPdf(title, prefs, update, state.openExportFolder)
        if (!destination) return
        state.setToast(destination.revealFailed ? t("exportRevealFailed") + " · " + destination.path : t("exportDone"))
      } : undefined,
      ...workspaceRenderOptions(),
      resolveImage: (src) => resolvePdfImage(noteDir, src),
      continueWithoutImages: async (sources) => {
        const answer = await askDialog({
          title: t("pdfMissingImages"),
          body: sources.join("\n"),
          actions: [
            { id: "cancel", label: t("cancel"), tone: "ghost" },
            { id: "print", label: t(direct ? "pdfExportAnyway" : "pdfPrintAnyway"), tone: "primary" },
          ],
        })
        return answer.action === "print"
      },
    })
  } catch (error) {
    state.setToast(explainError(errorMessage(error)))
  } finally {
    if (useWorkspace.getState().toast === hint) state.setToast(null)
  }
}
