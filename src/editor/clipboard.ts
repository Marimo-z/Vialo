import type { EditorView } from "@codemirror/view"
import { finalizeRenderedMarkdown, workspaceRenderOptions } from "../export/markdown"
import { formatSmartPaste } from "./smartPaste"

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
  })
  view.focus()
}

export async function copySelection(view: EditorView) {
  const selection = view.state.selection.main
  if (selection.empty) return
  await writeClipboard(view.state.doc.sliceString(selection.from, selection.to))
}

export async function cutSelection(view: EditorView) {
  const selection = view.state.selection.main
  if (selection.empty) return
  const text = view.state.doc.sliceString(selection.from, selection.to)
  await writeClipboard(text)
  view.dispatch({ changes: { from: selection.from, to: selection.to, insert: "" } })
  view.focus()
}

/** Paste with smart-paste transforms when enabled. */
export async function pasteClipboard(view: EditorView, smartPasteOn: boolean) {
  const text = await readClipboard()
  const selection = view.state.selection.main
  const selected = view.state.doc.sliceString(selection.from, selection.to)
  const next = smartPasteOn ? formatSmartPaste(text, selected) ?? text : text
  insertAtSelection(view, next)
}

export async function copyAsMarkdown(view: EditorView) {
  await writeClipboard(selectedOrDoc(view))
}

export async function copyAsHtml(view: EditorView) {
  await writeClipboard(await finalizeRenderedMarkdown(selectedOrDoc(view), workspaceRenderOptions()))
}

export async function copyAsPlain(view: EditorView) {
  await writeClipboard(selectedOrDoc(view))
}

export async function pasteAsPlain(view: EditorView) {
  insertAtSelection(view, await readClipboard())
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
