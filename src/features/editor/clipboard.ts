import MarkdownIt from "markdown-it"
import type { EditorView } from "@codemirror/view"
import { applySmartPaste } from "./smartPaste"

async function writeClipboard(text: string) {
  await navigator.clipboard.writeText(text)
}

async function readClipboard(rich: boolean) {
  if (rich && navigator.clipboard.read) {
    try {
      const items = await navigator.clipboard.read()
      const read = async (type: string) => {
        const item = items.find(entry => entry.types.includes(type))
        return item ? (await item.getType(type)).text() : ""
      }
      const text = await read("text/markdown") || await read("text/tab-separated-values") || await read("text/plain")
      const html = await read("text/html").catch(() => "")
      const sheetHint = items.some(item => item.types.includes("text/tab-separated-values") || item.types.includes("image/png"))
      if (text || html) return { text, html, sheetHint }
    } catch {
      // Some WebViews allow readText but deny access to rich clipboard formats.
    }
  }
  return { text: await navigator.clipboard.readText(), html: "", sheetHint: false }
}

function selectedOrDoc(view: EditorView): string {
  const selection = view.state.selection.main
  if (!selection.empty) return view.state.doc.sliceString(selection.from, selection.to)
  return view.state.doc.toString()
}

function insertAtSelection(view: EditorView, text: string) {
  const selection = view.state.selection.main
  view.dispatch({
    changes: { from: selection.from, to: selection.to, insert: text },
    selection: { anchor: selection.from + text.length },
    userEvent: "input.paste",
    scrollIntoView: true,
  })
  view.focus()
}

export async function copySelection(view: EditorView) {
  const selection = view.state.selection.main
  if (selection.empty) return
  await writeClipboard(view.state.doc.sliceString(selection.from, selection.to))
}

export async function cutSelection(view: EditorView) {
  const { selection: ranges, doc, readOnly } = view.state
  const selection = ranges.main
  if (readOnly || selection.empty) return
  const text = view.state.doc.sliceString(selection.from, selection.to)
  await writeClipboard(text)
  if (view.state.readOnly || view.state.doc !== doc) return
  view.dispatch({ changes: { from: selection.from, to: selection.to, insert: "" } })
  view.focus()
}

/** Paste with smart-paste transforms when enabled. */
export async function pasteClipboard(view: EditorView, smartPasteOn: boolean) {
  const { doc, selection: ranges, readOnly } = view.state
  if (readOnly) return
  const { text, html, sheetHint } = await readClipboard(smartPasteOn)
  if (view.state.readOnly || view.state.doc !== doc || !ranges.eq(view.state.selection)) return
  const raw = text.replace(/\r\n?/g, "\n")
  if (smartPasteOn && applySmartPaste(view, raw, html, sheetHint)) view.focus()
  else if (raw) insertAtSelection(view, raw)
}

export async function copyAsMarkdown(view: EditorView) {
  await writeClipboard(selectedOrDoc(view))
}

export async function copyAsHtml(view: EditorView) {
  const source = selectedOrDoc(view)
  const { finalizeRenderedMarkdown, workspaceRenderOptions } = await import("../export/markdown")
  await writeClipboard(await finalizeRenderedMarkdown(source, workspaceRenderOptions()))
}

const plainRenderer = new MarkdownIt({ html: false })

export function plainText(source: string) {
  const template = document.createElement("template")
  template.innerHTML = plainRenderer.render(source)
  const root = template.content
  for (const img of root.querySelectorAll("img")) img.replaceWith(img.alt)
  for (const br of root.querySelectorAll("br")) br.remove()
  for (const row of root.querySelectorAll("tr")) {
    row.replaceWith(Array.from(row.cells, cell => cell.textContent).join("\t"))
  }
  for (const list of root.querySelectorAll("ol, ul")) {
    let i = Number(list.getAttribute("start") ?? 1)
    for (const item of list.querySelectorAll(":scope > li")) item.prepend(list.tagName === "OL" ? (i++) + ". " : "• ")
  }
  for (const node of root.querySelectorAll("p")) node.append("\n")
  for (const node of root.querySelectorAll("pre > code")) {
    node.textContent = node.textContent?.replace(/\n$/, "") ?? ""
  }
  return (root.textContent ?? "").replace(/<br\s*\/?>/gi, "\n").replace(/\n{3,}/g, "\n\n").trim()
}

export async function copyAsPlain(view: EditorView) {
  await writeClipboard(plainText(selectedOrDoc(view)))
}

export async function pasteAsPlain(view: EditorView) {
  await pasteClipboard(view, false)
}

/** Open a system file picker and hand the image to the workspace insert path. */
export function pickImageFile(onFile: (file: File) => void) {
  const input = document.createElement("input")
  input.type = "file"
  input.accept = "image/*"
  input.onchange = () => {
    const file = input.files?.[0]
    if (file) onFile(file)
  }
  input.click()
}
