import { codeLabels } from "./codeHighlight"

/** Common fence languages for picker / context menu. */
const common = [
  "plaintext",
  "javascript",
  "js",
  "typescript",
  "ts",
  "jsx",
  "tsx",
  "python",
  "py",
  "java",
  "kotlin",
  "go",
  "rust",
  "c",
  "cpp",
  "c++",
  "csharp",
  "cs",
  "ruby",
  "php",
  "swift",
  "html",
  "css",
  "scss",
  "less",
  "json",
  "yaml",
  "yml",
  "toml",
  "xml",
  "markdown",
  "md",
  "sql",
  "shell",
  "sh",
  "bash",
  "basic",
  "zsh",
  "powershell",
  "ps1",
  "dockerfile",
  "docker",
  "diff",
  "ini",
  "graphql",
  "vue",
  "svelte",
  "mermaid",
  "math",
  "latex",
  "jade",
  "pug",
  "jinja2",
]

export const CODE_LANGUAGES = [...new Set([...common, ...codeLabels])]

export function filterCodeLanguages(query: string, limit = Infinity): string[] {
  const q = query.trim().toLowerCase()
  if (limit <= 0) return []
  if (!q) return CODE_LANGUAGES.slice(0, limit)
  return CODE_LANGUAGES
    .map((lang) => ({
      lang,
      score: lang === q ? 100 : lang.startsWith(q) ? 80 : lang.includes(q) ? 50 : 0,
    }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.lang.localeCompare(b.lang))
    .slice(0, limit)
    .map((item) => item.lang)
}
