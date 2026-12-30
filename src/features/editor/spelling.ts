import { storePreference } from "../../shared/portable"
import { invoke } from "@tauri-apps/api/core"
import { syntaxTree } from "@codemirror/language"
import { StateEffect, StateField, type EditorState } from "@codemirror/state"
import { Decoration, ViewPlugin, type EditorView, type ViewUpdate } from "@codemirror/view"
import { create } from "zustand"
import { findMathRanges } from "./diagrams"

const key = "vialo.spelling.language"
const personalKey = "vialo.spelling.personal"

function personalWords(): string[] {
  try {
    const words: unknown = JSON.parse(localStorage.getItem(personalKey) ?? "[]")
    return Array.isArray(words) ? words.filter(word => typeof word === "string") : []
  } catch { return [] }
}

export const useDictionary = create(() => ({ language: "", languages: [] as string[], personal: personalWords() }))

export function englishDictionaries(tags: string[]) {
  return [...new Set(tags.filter(tag => /^en(?:[-_]|$)/i.test(tag)))]
}

export function selectedDictionary(automatic = false) {
  const { language, languages } = useDictionary.getState()
  const available = englishDictionaries(languages)
  if (!automatic && available.includes(language)) return language
  const preferred = typeof navigator === "undefined" ? [] : navigator.languages
  for (const locale of [...preferred, "en-US"]) {
    const match = available.find(tag => tag.replace("_", "-").toLowerCase() === locale.toLowerCase())
    if (match) return match
  }
  return available[0]
}

export async function loadDictionaries() {
  const languages = englishDictionaries(await invoke<string[]>("spell_languages").catch((): string[] => []))
  const saved = localStorage.getItem(key) ?? ""
  useDictionary.setState({ languages, language: languages.includes(saved) ? saved : "" })
}

export function chooseDictionary(language: string) {
  useDictionary.setState({ language })
  storePreference(key, language)
}

type Ignore = { from: number; to: number; word: string; scope: "once" | "document" | "personal" }
const ignore = StateEffect.define<Ignore>()
const refreshWords = StateEffect.define<null>()

// Each open document has its own EditorState, including while switching tabs.
export const spellingExceptions = StateField.define<Ignore[]>({
  create: () => [],
  update(value, tr) {
    if (tr.docChanged && value.length) {
      value = value.flatMap(entry => {
        if (entry.scope === "document") return [entry]
        const from = tr.changes.mapPos(entry.from, 1)
        const to = tr.changes.mapPos(entry.to, -1)
        return from < to && tr.newDoc.sliceString(from, to).toLowerCase() === entry.word
          ? [{ ...entry, from, to }] : []
      })
    }
    for (const effect of tr.effects) {
      if (effect.is(ignore) && effect.value.scope !== "personal") value = [...value, effect.value]
    }
    return value
  },
})

function saveWords(personal: string[]) {
  storePreference(personalKey, JSON.stringify(personal))
  useDictionary.setState({ personal })
}

export function removePersonalWord(word: string, view?: EditorView | null) {
  saveWords(useDictionary.getState().personal.filter(item => item !== word))
  view?.dispatch({ effects: refreshWords.of(null) })
}

export function ignoreSpelling(view: EditorView, issue: ReturnType<typeof spellingAt>, scope: Ignore["scope"]) {
  if (!issue || issue.doc !== view.state.doc || view.state.readOnly) return
  const { from, to } = issue
  const word = view.state.sliceDoc(from, to).toLowerCase()
  if (scope === "personal") saveWords([...new Set([...useDictionary.getState().personal, word])].sort())
  view.dispatch({ effects: ignore.of({ from, to, word, scope }) })
}

const terms = new Set("vialo markdown commonmark windows macos linux android ios github gitlab git javascript typescript nodejs npm pnpm vite react vue tauri rust python vscode webview mermaid katex latex yaml json html css sql api utf emoji chatgpt openai".split(" "))

// Keep UTF-16 offsets identical to CodeMirror and the native spell checkers.
// Only eligible English tokens survive. Spaces separate words adjacent to CJK.
export function prose(state: EditorState, from: number, to: number) {
  const text = state.sliceDoc(from, to)
  const chars = text.split("")
  const mask = (start: number, end: number) => chars.fill(" ", Math.max(0, start - from), Math.min(chars.length, end - from))
  syntaxTree(state).iterate({ from, to, enter(node) {
    if (["FencedCode", "CodeBlock", "InlineCode", "URL", "Autolink", "HTMLTag", "HTMLBlock", "Image", "Table", "LinkLabel"].includes(node.name)) {
      mask(node.from, node.to)
      return false
    }
  } })
  for (const range of findMathRanges(text)) mask(from + range.from, from + range.to)
  const resources = /(?:https?:\/\/|www\.)[^\s<>\u3000-\u9fff]+|\b[\w.+-]+@[\w.-]+|(?<![\w.~@-])(?:[a-z]:)?(?:[\w.~@-]*[\\/])+[\w.@-]+|\b[\w-]+(?:\.[\w-]+)*\.(?:com|net|org|io|dev|cn|md|txt|png|jpe?g|gif|svg|webp|pdf|tsx?|jsx?|json|ya?ml|html|css|rs|py|zip)\b/gi
  for (const match of text.matchAll(resources)) mask(from + match.index, from + match.index + match[0].length)
  const words = new Set(useDictionary.getState().personal)
  for (const entry of state.field(spellingExceptions, false) ?? []) {
    if (entry.scope === "document") words.add(entry.word)
    else if (entry.from < to && entry.to > from) mask(entry.from, entry.to)
  }
  const output = Array<string>(text.length).fill(" ")
  for (const match of chars.join("").matchAll(/[\p{Script=Latin}\p{M}\d_]+(?:['’][\p{Script=Latin}]+)*/gu)) {
    const word = match[0]
    const lower = word.toLowerCase()
    if (word.length < 2 || word.length > 64 || !/^[a-z]+(?:['’][a-z]+)*$/i.test(word) ||
        /[a-z][A-Z]|^[A-Z]+$/.test(word) || terms.has(lower) || words.has(lower)) continue
    for (let i = 0; i < word.length; i++) output[match.index + i] = word[i]
  }
  return output.join("")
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
          const valid = issues.filter(([a, b]) => a >= 0 && b <= text.length && b > a &&
            /^[a-z]+(?:['’][a-z]+)*$/i.test(text.slice(a, b)))
          this.view.dispatch({ effects: checked.of(valid.map(([a, b, words]) => [from + a, from + b, words])) })
        } catch (error) { console.warn("Spell check failed", error) }
      }, 350)
    }
    update(update: ViewUpdate) {
      if (update.transactions.some(tr => tr.effects.some(effect => effect.is(ignore) || effect.is(refreshWords))) ||
          update.docChanged || update.viewportChanged || syntaxTree(update.state) !== syntaxTree(update.startState)) {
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
