import { invoke } from "@tauri-apps/api/core"
import { syntaxTree } from "@codemirror/language"
import { StateEffect, type EditorState } from "@codemirror/state"
import { Decoration, ViewPlugin, type EditorView, type ViewUpdate } from "@codemirror/view"
import { create } from "zustand"

const key = "vialo.spelling.language"
export const useDictionary = create(() => ({ language: "", languages: [] as string[] }))
export async function loadDictionaries() {
  const languages = await invoke<string[]>("spell_languages").catch((): string[] => [])
  const saved = localStorage.getItem(key) ?? ""
  useDictionary.setState({ languages, language: languages.includes(saved) ? saved : "" })
}

export function chooseDictionary(language: string) {
  useDictionary.setState({ language })
  localStorage.setItem(key, language)
}

export function prose(state: EditorState, from: number, to: number) {
  const text = state.sliceDoc(from, to)
  const chars = text.split("")
  const mask = (start: number, end: number) => chars.fill(" ", Math.max(0, start - from), Math.min(chars.length, end - from))
  syntaxTree(state).iterate({ from, to, enter(node) {
    if (["FencedCode", "CodeBlock", "InlineCode", "URL", "Autolink", "HTMLTag", "HTMLBlock"].includes(node.name)) {
      mask(node.from, node.to)
      return false
    }
  } })
  for (const match of text.matchAll(/(?:https?:\/\/|www\.)[^\s<>]+|\S+@\S+/gi)) {
    mask(from + match.index, from + match.index + match[0].length)
  }
  return chars.join("").replace(/\0/g, " ")
}

type Issue = [number, number, string[]]
const checked = StateEffect.define<Issue[]>()
const marks = new WeakMap<EditorView, Issue[]>()
export function spellingAt(view: EditorView, pos: number) {
  const issue = marks.get(view)?.find(([start, end]) => start <= pos && pos < end)
  if (!issue) return
  const [from, to, suggestions] = issue
  return { from, to, suggestions, doc: view.state.doc }
}

export function dictionaryExtension(language: string) {
  return ViewPlugin.fromClass(class {
    decorations = Decoration.none
    timer = 0
    token = 0
    constructor(readonly view: EditorView) { this.schedule() }
    destroy() {
      window.clearTimeout(this.timer)
      ++this.token
      marks.delete(this.view)
    }
    schedule() {
      this.destroy()
      const token = this.token
      this.timer = window.setTimeout(async () => {
        const { state, viewport } = this.view
        const from = viewport.from
        const text = prose(state, from, Math.min(viewport.to, from + 48000))
        if (!text.trim()) return
        try {
          const issues = await invoke<Issue[]>("spell_check", { language, text })
          if (token !== this.token || state.doc !== this.view.state.doc) return
          this.view.dispatch({ effects: checked.of(issues.map(([a,b,words]) => [from+a, from+b, words])) })
        } catch (error) { console.warn("Spell check failed", error) }
      }, 350)
    }
    update(update: ViewUpdate) {
      if (update.docChanged || update.viewportChanged || syntaxTree(update.state) !== syntaxTree(update.startState)) {
        this.decorations = Decoration.none
        this.schedule()
        return
      }
      for (const transaction of update.transactions) for (const effect of transaction.effects) {
        if (!effect.is(checked)) continue
        marks.set(this.view, effect.value)
        this.decorations = Decoration.set(effect.value.map(([from,to]) =>
          Decoration.mark({ class: "cm-spelling" }).range(from,to)), true)
      }
    }
  }, { decorations: plugin => plugin.decorations })
}
