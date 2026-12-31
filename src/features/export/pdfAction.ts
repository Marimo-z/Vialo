import { useGeneral } from "../settings/general"
import { afterExport, optionsFor, papers } from "./formats"
import { invoke } from "@tauri-apps/api/core"
import type { ExportResult } from "../../shared/api"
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
export function exportPng() { return outputActive(true, true) }
export function printActive() { return outputActive(false) }

async function outputActive(direct: boolean, png = false) {
  const state = useWorkspace.getState()
  const tab = state.tabs.find(({ id }) => id === state.activeId)
  const doc = tab && documents.get(tab.id)
  if (!tab || !doc || isPlain(tab.path ?? tab.recoveredFrom)) return
  const sourcePath = tab.path ?? tab.recoveredFrom ?? null
  const noteDir = sourcePath ? parentDir(sourcePath) : state.root ?? ""
  const title = noteTitle(sourcePath, t("untitled"))
  const prefs = pdfPreferences()
  const hint = png ? t("expBusy") : t(direct ? "pdfPreparing" : "pdfPrintHint")
  state.setToast(hint)
  try {
    const markdown = doc.text
    const [{ printMarkdown }, { workspaceRenderOptions }] = await Promise.all([import("./pdf"), import("./markdown")])
    await printMarkdown({
      markdown,
      title,
      typography: direct ? prefs : state,
      preview: direct ? async (update, article) => {
        const { previewPdf } = await import("./PdfPreview")
        if (!png) state.setToast(null)
        const settings = optionsFor("pdf")
        article.classList.toggle("chapter-pages", settings.chapters && !png)
        const reveal = afterExport(png ? "png" : "pdf", state.openExportFolder)
        async function images(paged: boolean): Promise<ExportResult | undefined> {
          const image = optionsFor("png")
          const [width, height] = papers[settings.paper]
          const { top, bottom, left, right } = settings
          const layout = { width, height: Number(height), left, right, top, bottom }
          const labels = { title: "", date: "", numbers: false }
          article.style.backgroundColor = image.background
          document.body.style.setProperty("--image-paper", image.background)
          article.classList.toggle("chapter-pages", paged && settings.chapters)
          if (!paged) {
            layout.height = 3000
            await update(prefs, labels, layout)
            layout.height = Math.ceil(article.scrollHeight * 25.4 / 96) + top + bottom + 4
          }
          async function fallback() {
            const choice = await askDialog({ title: t("expLimit"), actions: [
              { id: "cancel", label: t("cancel"), tone: "ghost" },
              { id: "pages", label: t("expPaged"), tone: "primary" },
            ] })
            if (choice.action === "pages") return images(true)
          }
          if (!paged && (layout.height > 3000 || layout.height / width * image.width > 16000)) return fallback()
          await update(prefs, labels, layout)
          const [id, count] = await invoke<[number,number]>("preview_pdf", { layout, labels })
          try {
            if (!paged && count !== 1) return fallback()
            return await invoke<ExportResult>("export_png", { id, width: image.width, title, reveal })
          } finally { await invoke("release_pdf", { id }) }
        }
        const destination = png ? await images(optionsFor("png").paged) : await previewPdf(title, prefs, update, reveal)
        if (!destination) return
        if (destination.revealFailed || useGeneral.getState().exportFeedback) state.setToast(destination.revealFailed ? t("exportRevealFailed") + " · " + destination.path : t("exportDone"))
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
    if (png) document.body.style.removeProperty("--image-paper")
    if (useWorkspace.getState().toast === hint) state.setToast(null)
  }
}
