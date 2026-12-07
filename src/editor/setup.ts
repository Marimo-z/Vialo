import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands"
import { markdown } from "@codemirror/lang-markdown"
import { indentOnInput, syntaxHighlighting, syntaxTree } from "@codemirror/language"
import { languages } from "@codemirror/language-data"
import { Compartment, EditorState, type Extension } from "@codemirror/state"
import { drawSelection, EditorView, highlightActiveLine, keymap, lineNumbers, placeholder } from "@codemirror/view"
import type { SyntaxNode } from "@lezer/common"
import { classHighlighter } from "@lezer/highlight"
import { GFM } from "@lezer/markdown"
import { t } from "../i18n"
import { resolveNoteUrl } from "../lib/paths"
import { api } from "../api"
import { useWorkspace } from "../store"
import { autoPair } from "./autoPair"
import { editorBridge } from "./bridge"
import {
  defaultPreviewOptions,
  livePreview,
  previewOptionsFacet,
  resolveImageFacet,
  type PreviewOptions,
} from "./livePreview"
import { formatSmartPaste } from "./smartPaste"
import { typewriterExtension } from "./typewriter"

export const liveCompartment = new Compartment()
export const imageCompartment = new Compartment()
export const gutterCompartment = new Compartment()
export const appearanceCompartment = new Compartment()
export const typewriterCompartment = new Compartment()
export const previewOptionsCompartment = new Compartment()
export const behaviorCompartment = new Compartment()

export function imageResolver(noteDir: string) {
  return (url: string) => {
    const trimmed = url.trim()
    if (/^(https?:|data:|asset:)/i.test(trimmed)) return trimmed
    const absolute = noteDir ? resolveNoteUrl(noteDir, trimmed) : null
    if (!absolute) return trimmed
    try {
      return api.imageSrc(absolute)
    } catch {
      return trimmed
    }
  }
}

export function behaviorExtensions(autoPairOn: boolean, smartPasteOn: boolean): Extension[] {
  const extensions: Extension[] = []
  if (autoPairOn) extensions.push(autoPair())
  if (smartPasteOn) {
    extensions.push(
      EditorView.domEventHandlers({
        paste(event, view) {
          if (imageFile(event.clipboardData?.files)) return false
          const text = event.clipboardData?.getData("text/plain")
          if (!text) return false
          const selection = view.state.selection.main
          const selected = view.state.doc.sliceString(selection.from, selection.to)
          const next = formatSmartPaste(text, selected)
          if (!next) return false
          event.preventDefault()
          view.dispatch({
            changes: { from: selection.from, to: selection.to, insert: next },
            selection: { anchor: selection.from + next.length },
          })
          return true
        },
      }),
    )
  }
  return extensions
}

export function modeEffects(
  sourceMode: boolean,
  noteDir: string,
  typewriter = false,
  preview: PreviewOptions = defaultPreviewOptions,
  autoPairOn = true,
  smartPasteOn = true,
) {
  return [
    liveCompartment.reconfigure(sourceMode ? [] : livePreview()),
    imageCompartment.reconfigure(resolveImageFacet.of(imageResolver(noteDir))),
    gutterCompartment.reconfigure(sourceMode ? lineNumbers() : []),
    appearanceCompartment.reconfigure(EditorView.editorAttributes.of({ class: sourceMode ? "is-source" : "is-live" })),
    typewriterCompartment.reconfigure(typewriter ? typewriterExtension() : []),
    previewOptionsCompartment.reconfigure(previewOptionsFacet.of(preview)),
    behaviorCompartment.reconfigure(behaviorExtensions(autoPairOn, smartPasteOn)),
  ]
}

function imageFile(list: FileList | null | undefined): File | null {
  if (!list) return null
  return [...list].find((file) => file.type.startsWith("image/")) ?? null
}

export function linkAt(view: EditorView, pos: number): string | null {
  let node: SyntaxNode | null = syntaxTree(view.state).resolveInner(pos, 1)
  while (node && node.name !== "Link" && node.name !== "URL" && node.name !== "Autolink") node = node.parent
  if (!node) return null
  if (node.name === "URL" || node.name === "Autolink") return view.state.doc.sliceString(node.from, node.to)
  const url = node.getChild("URL")
  return url ? view.state.doc.sliceString(url.from, url.to) : null
}

export function editorExtensions(onUpdate: Extension): Extension[] {
  const autoPairOn = useWorkspace.getState().autoPair
  const smartPasteOn = useWorkspace.getState().smartPaste
  return [
    liveCompartment.of(livePreview()),
    imageCompartment.of(resolveImageFacet.of((url) => url)),
    gutterCompartment.of([]),
    appearanceCompartment.of(EditorView.editorAttributes.of({ class: "is-live" })),
    typewriterCompartment.of([]),
    previewOptionsCompartment.of(previewOptionsFacet.of(defaultPreviewOptions)),
    behaviorCompartment.of(behaviorExtensions(autoPairOn, smartPasteOn)),
    markdown({
      codeLanguages: languages,
      extensions: GFM,
      addKeymap: true,
      completeHTMLTags: false,
      pasteURLAsLink: false,
    }),
    syntaxHighlighting(classHighlighter),
    history(),
    drawSelection(),
    highlightActiveLine(),
    indentOnInput(),
    EditorView.lineWrapping,
    EditorView.contentAttributes.of({ spellcheck: "false", autocapitalize: "off" }),
    EditorView.theme({
      ".cm-content": { caretColor: "var(--caret)" },
      ".cm-cursor, .cm-dropCursor": { borderLeftColor: "var(--caret) !important" },
      "&.cm-focused .cm-cursor": { borderLeftColor: "var(--caret) !important" },
    }),
    placeholder(t("startWriting")),
    keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
    onUpdate,
    EditorView.domEventHandlers({
      paste(event) {
        const image = imageFile(event.clipboardData?.files)
        if (!image) return false
        event.preventDefault()
        editorBridge.onImage(image)
        return true
      },
      drop(event) {
        const image = imageFile(event.dataTransfer?.files)
        if (!image) return false
        event.preventDefault()
        editorBridge.onImage(image)
        return true
      },
      click(event, view) {
        if (!(event.metaKey || event.ctrlKey)) return false
        const pos = view.posAtCoords({ x: event.clientX, y: event.clientY })
        if (pos == null) return false
        const url = linkAt(view, pos)
        if (!url) return false
        event.preventDefault()
        editorBridge.onLink(url)
        return true
      },
    }),
  ]
}

export function createState(text: string, extensions: Extension[]) {
  return EditorState.create({ doc: text, extensions })
}
