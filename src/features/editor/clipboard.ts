import type { EditorView } from "@codemirror/view"
import { smartPasteForSelection } from "./smartPaste"

async function writeClipboard(text: string) {
  await navigator.clipboard.writeText(text)
}

async function readClipboard(): Promise<string> {
  return navigator.clipboard.readText()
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
  const text = await readClipboard()
  if (view.state.readOnly || view.state.doc !== doc || !ranges.eq(view.state.selection)) return
  const raw = text.replace(/\r\n?/g, "\n")
  const next = smartPasteOn ? smartPasteForSelection(view.state, raw) ?? raw : raw
  insertAtSelection(view, next)
}

export async function copyAsMarkdown(view: EditorView) {
  await writeClipboard(selectedOrDoc(view))
}

export async function copyAsHtml(view: EditorView) {
  const source = selectedOrDoc(view)
  const { finalizeRenderedMarkdown, workspaceRenderOptions } = await import("../export/markdown")
  await writeClipboard(await finalizeRenderedMarkdown(source, workspaceRenderOptions()))
}

export async function copyAsPlain(view: EditorView) {
  await writeClipboard(selectedOrDoc(view))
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
