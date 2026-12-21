import { dictionaryExtension, spellingAt, useDictionary } from "./spelling"
import { noteCompletion } from "./noteCompletion"
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands"
import { markdown } from "@codemirror/lang-markdown"
import { indentOnInput, syntaxHighlighting, syntaxTree } from "@codemirror/language"
import { Compartment, EditorState, type Extension, type Range } from "@codemirror/state"
import {
  Decoration,
  EditorView,
  tooltips,
  highlightActiveLine,
  keymap,
  lineNumbers,
  placeholder,
  ViewPlugin,
  type DecorationSet,
  type ViewUpdate,
} from "@codemirror/view"
import type { SyntaxNode } from "@lezer/common"
import { codeHighlighter, preloadFenceLanguages, resolveCodeLanguage } from "./codeHighlight"
import { GFM } from "@lezer/markdown"
import { t } from "../i18n"
import { resolveDisplayImageSrc, syncImageSrc } from "../lib/imageSrc"
import { useWorkspace } from "../store"
import { autoPair } from "./autoPair"
import { editorBridge } from "./bridge"
import { fenceLangPicker } from "./fenceLangPicker"
import { fenceAt } from "./format"
import { htmlEditField } from "./htmlEdit"
import { tableAction, tableEditField } from "./tableOps"
import { tableToolbar } from "./tableToolbar"
import {
  defaultPreviewOptions,
  livePreview,
  previewOptionsFacet,
  resolveImageAsyncFacet,
  resolveImageFacet,
  type PreviewOptions,
} from "./livePreview"
import { findHighlight } from "./find"
import { smartPasteForSelection } from "./smartPaste"
import { pairFences, writingKeys } from "./writing"
import { typewriterExtension } from "./typewriter"

export const liveCompartment = new Compartment()
export const imageCompartment = new Compartment()
export const gutterCompartment = new Compartment()
export const appearanceCompartment = new Compartment()
export const typewriterCompartment = new Compartment()
export const readOnlyCompartment = new Compartment()
export const previewOptionsCompartment = new Compartment()
export const behaviorCompartment = new Compartment()
export const spellcheckCompartment = new Compartment()

export function readOnlyExtension(on: boolean): Extension {
  return on
    ? [
        EditorState.readOnly.of(true),
        EditorView.editable.of(false),
        EditorView.contentAttributes.of({ tabindex: "0", "aria-readonly": "true" }),
        EditorState.transactionFilter.of((transaction) => transaction.docChanged ? [] : transaction),
      ]
    : [EditorState.readOnly.of(false), EditorView.editable.of(true)]
}

export function spellcheckExtension(on: boolean): Extension {
  const language = on && useDictionary.getState().language
  return [EditorView.contentAttributes.of({
    spellcheck: on && !language ? "true" : "false",
    autocapitalize: "off",
  }), language ? dictionaryExtension(language) : on ? fenceSpellcheckOff() : []]
}

/** Keep fenced and indented code out of the spellchecker when prose checking is on. */
function fenceSpellcheckOff() {
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet
      constructor(view: EditorView) {
        this.decorations = fenceSpellcheckDecos(view)
      }
      update(update: ViewUpdate) {
        const treeChanged = syntaxTree(update.state) !== syntaxTree(update.startState)
        if (update.docChanged || update.viewportChanged || treeChanged) {
          this.decorations = fenceSpellcheckDecos(update.view)
        }
      }
    },
    { decorations: (value) => value.decorations },
  )
}

function fenceSpellcheckDecos(view: EditorView): DecorationSet {
  const decos: Range<Decoration>[] = []
  const seen = new Set<number>()
  const tree = syntaxTree(view.state)
  for (const { from, to } of view.visibleRanges) {
    tree.iterate({
      from,
      to,
      enter(node) {
        if (["InlineCode", "URL", "Autolink", "HTMLTag"].includes(node.name) && node.to > node.from) {
          decos.push(Decoration.mark({ attributes: { spellcheck: "false" } }).range(node.from, node.to))
          return false
        }
        if (node.name !== "FencedCode" && node.name !== "CodeBlock") return
        const doc = view.state.doc
        const start = doc.lineAt(node.from).number
        const end = doc.lineAt(Math.max(node.from, node.to - 1)).number
        for (let line = start; line <= end; line += 1) {
          const pos = doc.line(line).from
          if (seen.has(pos)) continue
          seen.add(pos)
          decos.push(Decoration.line({ attributes: { spellcheck: "false" } }).range(pos))
        }
        return false
      },
    })
  }
  for (const { from, to } of view.visibleRanges) {
    const text = view.state.sliceDoc(from, to)
    for (const match of text.matchAll(/(?:https?:\/\/|www\.)[^\s<>]+|\S+@\S+/gi)) {
      const start = from + match.index
      decos.push(Decoration.mark({ attributes: { spellcheck: "false" } }).range(start, start + match[0].length))
    }
  }
  return Decoration.set(decos, true)
}

export function imageResolver(noteDir: string) {
  return (url: string) => syncImageSrc(noteDir, url)
}

export function imageAsyncResolver(noteDir: string) {
  return (url: string) => resolveDisplayImageSrc(noteDir, url)
}

export function imageExtensions(noteDir: string): Extension[] {
  return [
    resolveImageFacet.of(imageResolver(noteDir)),
    resolveImageAsyncFacet.of(imageAsyncResolver(noteDir)),
  ]
}

export function behaviorExtensions(autoPairOn: boolean, smartPasteOn: boolean): Extension[] {
  const extensions: Extension[] = []
  if (autoPairOn) extensions.push(autoPair(), pairFences.of(true))
  if (smartPasteOn) {
    extensions.push(
      EditorView.domEventHandlers({
        paste(event, view) {
          if (view.state.readOnly) return false
          if (imageFile(event.clipboardData?.files)) return false
          const text = event.clipboardData?.getData("text/plain")
          if (!text) return false
          const selection = view.state.selection.main
          const next = smartPasteForSelection(view.state, text)
          if (!next) return false
          event.preventDefault()
          view.dispatch({
            changes: { from: selection.from, to: selection.to, insert: next },
            selection: { anchor: selection.from + next.length },
            userEvent: "input.paste",
            scrollIntoView: true,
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
  readOnly = false,
) {
  return [
    liveCompartment.reconfigure(sourceMode ? [] : livePreview()),
    imageCompartment.reconfigure(imageExtensions(noteDir)),
    gutterCompartment.reconfigure(sourceMode ? lineNumbers() : []),
    appearanceCompartment.reconfigure(
      EditorView.editorAttributes.of({
        class: `${sourceMode ? "is-source" : "is-live"}${readOnly ? " is-readonly" : ""}`,
      }),
    ),
    typewriterCompartment.reconfigure(typewriter ? typewriterExtension() : []),
    readOnlyCompartment.reconfigure(readOnlyExtension(readOnly)),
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

// A long unbroken paragraph makes Markdown reparsing proportional to the
// entire paragraph. Activate the grammar on the first structural edit.
export function proseLanguage(text: string): Extension[] {
  const language = markdown({
    codeLanguages: (info) => resolveCodeLanguage(info),
    extensions: GFM,
    addKeymap: true,
    completeHTMLTags: false,
    pasteURLAsLink: false,
  })
  const hasMarkup = (value:string) => /[^a-zA-Z0-9 \n\u3400-\u9fff，。；！？、：“”‘’（）《》…]/.test(value) || /^ {4}/m.test(value)
  if (text.length < 100_000 || hasMarkup(text)) return [language]
  const slot = new Compartment()
  return [slot.of(EditorState.transactionExtender.of(tr => {
    if (!tr.docChanged) return null
    let activate = tr.newDoc.length < 100_000
    tr.changes.iterChanges((_a,_b,from,_to,inserted) => {
      if (hasMarkup(inserted.toString()) || /^ {4}/.test(tr.newDoc.lineAt(from).text) ||
          /^ {4}/m.test(tr.newDoc.sliceString(from,Math.min(tr.newDoc.length,from+inserted.length+4)))) activate = true
    })
    return activate ? { effects: slot.reconfigure(language) } : null
  }))]
}

export function editorExtensions(onUpdate: Extension, initialText = ""): Extension[] {
  const autoPairOn = useWorkspace.getState().autoPair
  const smartPasteOn = useWorkspace.getState().smartPaste
  preloadFenceLanguages()
  return [
    // Must update before live preview so cell/HTML edit effects are visible while decorations rebuild.
    tooltips({ tooltipSpace: view => view.scrollDOM.getBoundingClientRect() }),
    noteCompletion,
    tableEditField,
    htmlEditField,
    findHighlight(),
    liveCompartment.of(livePreview()),
    imageCompartment.of(imageExtensions("")),
    gutterCompartment.of([]),
    appearanceCompartment.of(EditorView.editorAttributes.of({ class: "is-live" })),
    typewriterCompartment.of([]),
    readOnlyCompartment.of(readOnlyExtension(useWorkspace.getState().readOnlyMode)),
    previewOptionsCompartment.of(previewOptionsFacet.of(defaultPreviewOptions)),
    behaviorCompartment.of(behaviorExtensions(autoPairOn, smartPasteOn)),
    spellcheckCompartment.of(spellcheckExtension(useWorkspace.getState().spellcheck)),
    writingKeys,
    ...proseLanguage(initialText),
    fenceLangPicker,
    tableToolbar,
    syntaxHighlighting(codeHighlighter),
    history(),
    // Native browser selection (Typora-style) — skip drawSelection overlays.
    highlightActiveLine(),
    indentOnInput(),
    EditorView.lineWrapping,
    EditorView.theme({
      ".cm-content": { caretColor: "var(--caret)" },
    }),
    placeholder(t("startWriting")),
    keymap.of([
      {
        key: "Ctrl-Enter",
        run: (view) => tableAction(view, "rowBelow"),
      },
      {
        key: "Alt-ArrowUp",
        run: (view) => tableAction(view, "rowUp"),
      },
      {
        key: "Alt-ArrowDown",
        run: (view) => tableAction(view, "rowDown"),
      },
      {
        key: "Alt-ArrowLeft",
        run: (view) => tableAction(view, "colLeftMove"),
      },
      {
        key: "Alt-ArrowRight",
        run: (view) => tableAction(view, "colRightMove"),
      },
      ...defaultKeymap,
      ...historyKeymap,
      indentWithTab,
    ]),
    onUpdate,
    EditorView.domEventHandlers({
      paste(event, view) {
        if (view.state.readOnly) return false
        const image = imageFile(event.clipboardData?.files)
        if (!image) return false
        event.preventDefault()
        editorBridge.onImage(image)
        return true
      },
      drop(event, view) {
        if (view.state.readOnly) {
          event.preventDefault()
          return true
        }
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
      contextmenu(event, view) {
        if (event.shiftKey && useWorkspace.getState().spellcheck) return false
        event.preventDefault()
        const pos = view.posAtCoords({ x: event.clientX, y: event.clientY })
        if (pos != null) {
          const line = view.state.doc.lineAt(pos)
          const selection = view.state.selection.main
          if (selection.empty || pos < selection.from || pos > selection.to) {
            view.dispatch({ selection: { anchor: Math.min(Math.max(pos, line.from), line.to) } })
          }
        }
        const head = view.state.selection.main.head
        editorBridge.onContextMenu({
          x: event.clientX,
          y: event.clientY,
          fence: fenceAt(view, head),
          spelling: spellingAt(view, pos ?? head),
        })
        return true
      },
    }),
  ]
}

export function createState(text: string, extensions: Extension[]) {
  return EditorState.create({ doc: text, extensions })
}
