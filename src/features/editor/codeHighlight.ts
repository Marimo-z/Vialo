import { LanguageDescription, LanguageSupport, StreamLanguage } from "@codemirror/language"
import { languages } from "@codemirror/language-data"
import { tagHighlighter, tags } from "@lezer/highlight"

// GraphQL isn't in language-data. Keep its lexer local and independent of a schema.
const graphql = LanguageDescription.of({
  name: "GraphQL", alias: ["gql"],
  support: new LanguageSupport(StreamLanguage.define({
    name: "graphql",
    startState: () => ({ block: false }),
    token(stream, state) {
      if (state.block || stream.match('"""')) {
        state.block = !stream.match(/^.*?"""/)
        if (state.block) stream.skipToEnd()
        return "string"
      }
      if (stream.match(/^#.*/)) return "comment"
      if (stream.match(/^"(?:\\.|[^"\\])*"?/)) return "string"
      if (stream.match(/^(?:query|mutation|subscription|fragment|on|schema|type|interface|input|enum|scalar|union|extend|directive|implements)\b/)) return "keyword"
      if (stream.match(/^(?:null|true|false)\b/)) return "atom"
      if (stream.match(/^[$@]\w+/)) return "variableName.special"
      if (stream.match(/^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/)) return "number"
      if (stream.match(/^[A-Z]\w*/)) return "typeName"
      if (stream.match(/^\w+/)) return "propertyName"
      if (stream.eatSpace()) return null
      stream.next()
      return "punctuation"
    },
  })),
})

export const codeParsers = [...languages, graphql]

export function parserLabel(name: string) {
  return name.toLowerCase().replace(/[\s()]+/g, "-").replace(/-$/, "")
}

/** Fence labels that should stay plain (or are rendered by another widget). */
const SKIP = new Set(["plaintext", "text", "txt", "plain", "none", "mermaid", "math", "katex"])

/**
 * Labels that are common in markdown fences but are not a CodeMirror
 * language name or alias. Values are looked up again by name / alias / extension.
 */
const EXTRA: Record<string, string> = {
  postgres: "postgresql", pgsql: "postgresql", mssql: "ms-sql", mariadb: "mariadb-sql",
  basic: "vb.net", vb: "vb.net", svelte: "html", astro: "html",
  jsonc: "json", jsonl: "json", ndjson: "json", env: "ini", dotenv: "ini",
  objc: "objective-c", "objective-cpp": "objective-c++", fs: "f#", fsharp: "f#",
  shellsession: "shell", fish: "shell", nodejs: "javascript", node: "javascript",
  mjs: "javascript", cjs: "javascript", mts: "typescript", cts: "typescript",
  "react-jsx": "jsx", "react-tsx": "tsx", py3: "python", python3: "python",
  docker: "dockerfile",
  golang: "go",
  py: "python",
  pyw: "python",
  rs: "rust",
  kt: "kotlin",
  kts: "kotlin",
  ps: "powershell",
  ps1: "powershell",
  pwsh: "powershell",
  h: "c",
  hpp: "cpp",
  hxx: "cpp",
  cc: "cpp",
  cxx: "cpp",
  "c++": "cpp",
  cs: "csharp",
  "c#": "csharp",
  rb: "ruby",
  yml: "yaml",
  md: "markdown",
  console: "shell",
  zsh: "shell",
  bash: "shell",
  sh: "shell",
  proto: "protobuf",
  tex: "stex",
  jinja2: "jinja",
  jade: "pug",
  patch: "diff",
  gql: "graphql",
}

/** Warm only the most common fences at startup; others load on first use. */
const PRELOAD = ["javascript", "typescript", "python", "json", "shell", "markdown"]

let preloaded = false

function fenceToken(info: string): string {
  return info.trim().toLowerCase().replace(/^(?:\{\.|language-|lang-)/, "").replace(/\}$/, "").split(/[\s{]/)[0]?.replace(/[,:]+$/, "") ?? ""
}

// Names outrank aliases, and aliases outrank ambiguous filename extensions.
// Build this once: the preview also looks up indentation on every block.
const byLabel = new Map<string, LanguageDescription>()
for (const lang of codeParsers) byLabel.set(parserLabel(lang.name), lang)
for (const lang of codeParsers) {
  for (const alias of lang.alias) if (!byLabel.has(alias)) byLabel.set(alias, lang)
}
for (const lang of codeParsers) {
  for (const ext of lang.extensions) if (ext.length > 1 && !byLabel.has(ext)) byLabel.set(ext, lang)
}

/** Resolve a fenced-code info string to a language, without fuzzy substring matches. */
export function resolveCodeLanguage(info: string): LanguageDescription | null {
  const token = fenceToken(info)
  if (!token || SKIP.has(token)) return null
  const mapped = Object.hasOwn(EXTRA, token) ? EXTRA[token] : token
  return byLabel.get(mapped) ?? null
}

export const codeLabels = [
  ...codeParsers.map(lang => parserLabel(lang.name)),
  ...codeParsers.flatMap(lang => lang.alias.filter(alias => !/\s/.test(alias))),
  ...Object.keys(EXTRA),
]

/** Start loading the languages people actually fence, so the first block is not plain. */
export function preloadFenceLanguages() {
  if (preloaded) return
  preloaded = true
  for (const name of PRELOAD) {
    const lang = resolveCodeLanguage(name)
    if (lang && !lang.support) void lang.load().catch(() => undefined)
  }
}

/**
 * Token classes for nested code parsers. More specific tags (functions,
 * tags, constants) are listed so they don't collapse into keyword / variable.
 */
export const codeHighlighter = tagHighlighter([
  { tag: tags.keyword, class: "tok-keyword" },
  { tag: tags.controlKeyword, class: "tok-keyword" },
  { tag: tags.definitionKeyword, class: "tok-keyword" },
  { tag: tags.moduleKeyword, class: "tok-keyword" },
  { tag: tags.operatorKeyword, class: "tok-keyword" },
  { tag: tags.modifier, class: "tok-modifier" },
  { tag: tags.self, class: "tok-self" },
  { tag: tags.null, class: "tok-null" },
  { tag: tags.atom, class: "tok-atom" },
  { tag: tags.bool, class: "tok-bool" },
  { tag: tags.string, class: "tok-string" },
  { tag: [tags.special(tags.string), tags.escape], class: "tok-string2" },
  { tag: tags.regexp, class: "tok-regexp" },
  { tag: tags.number, class: "tok-number" },
  { tag: tags.function(tags.variableName), class: "tok-function" },
  { tag: tags.function(tags.propertyName), class: "tok-function" },
  { tag: tags.function(tags.definition(tags.variableName)), class: "tok-function" },
  { tag: tags.function(tags.punctuation), class: "tok-function" },
  { tag: tags.definition(tags.variableName), class: "tok-variableName tok-definition" },
  { tag: tags.variableName, class: "tok-variableName" },
  { tag: tags.local(tags.variableName), class: "tok-variableName tok-local" },
  { tag: tags.special(tags.variableName), class: "tok-variableName2" },
  { tag: tags.propertyName, class: "tok-propertyName" },
  { tag: tags.definition(tags.propertyName), class: "tok-propertyName tok-definition" },
  { tag: tags.attributeName, class: "tok-attributeName" },
  { tag: tags.attributeValue, class: "tok-string" },
  { tag: tags.typeName, class: "tok-typeName" },
  { tag: tags.definition(tags.typeName), class: "tok-typeName" },
  { tag: tags.className, class: "tok-className" },
  { tag: tags.definition(tags.className), class: "tok-className" },
  { tag: tags.namespace, class: "tok-namespace" },
  { tag: tags.macroName, class: "tok-macroName" },
  { tag: tags.labelName, class: "tok-labelName" },
  { tag: tags.tagName, class: "tok-tagName" },
  { tag: tags.angleBracket, class: "tok-angleBracket" },
  { tag: tags.operator, class: "tok-operator" },
  { tag: tags.punctuation, class: "tok-punctuation" },
  { tag: tags.comment, class: "tok-comment" },
  { tag: tags.lineComment, class: "tok-comment" },
  { tag: tags.blockComment, class: "tok-comment" },
  { tag: tags.docComment, class: "tok-comment" },
  { tag: tags.meta, class: "tok-meta" },
  { tag: tags.invalid, class: "tok-invalid" },
  { tag: tags.link, class: "tok-link" },
  { tag: tags.url, class: "tok-url" },
  { tag: tags.heading, class: "tok-heading" },
  { tag: tags.inserted, class: "tok-inserted" },
  { tag: tags.deleted, class: "tok-deleted" },
  { tag: tags.literal, class: "tok-literal" },
  { tag: tags.emphasis, class: "tok-emphasis" },
  { tag: tags.strong, class: "tok-strong" },
])
