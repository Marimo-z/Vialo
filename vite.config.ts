import { fileURLToPath } from "node:url"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vitest/config"

// The parser ships its runtime and every generated JSON grammar in one module.
// Extract only static literals so the grammar data can be cached separately.
function diagramGrammars(): import("vite").Plugin {
  const moduleId = "virtual:diagram-grammars"
  const grammars = new Map<string, string>()
  return {
    name: "diagram-grammars",
    apply: "build",
    resolveId(id) {
      if (id === moduleId) return "\0" + id
    },
    load(id) {
      if (id === "\0" + moduleId) return [...grammars].map(([name, value]) => 'export const ' + name + '=' + value).join("\n")
    },
    transform(code, id) {
      if (!id.includes("/@mermaid-js/parser/") || !code.includes("loadGrammarFromJson(")) return
      // esbuild's private module factories use the build machine's full pnpm
      // paths as method names. Only the package-relative suffix is needed.
      const portable = code.replace(/^  "\.\.\/\.\.\/node_modules\/\.pnpm\/[^/]+\/node_modules\/(?=[^"]+"\()/gm, '  "')
      const result = portable.replace(/loadGrammarFromJson\((`(?:\\.|[^`\\])*`)\)/g, (match, literal: string) => {
        if (literal.includes("${")) return match
        const name = "grammar" + grammars.size
        grammars.set(name, literal)
        return "loadGrammarFromJson(grammarData." + name + ")"
      })
      if (result !== portable) return 'import * as grammarData from "' + moduleId + '"\n' + result
    },
  }
}

export default defineConfig({
  plugins: [
    react(),
    diagramGrammars(),
    {
      name: "katex-webview-fonts",
      enforce: "pre",
      transform(css, id) {
        // All supported WebViews use WOFF2. Keep the raw export stylesheet intact.
        if (!id.endsWith("/katex/dist/katex.min.css")) return
        return css.replace(/,url\(fonts\/[^)]+\.(woff|ttf)\) format\("[^"]+"\)/g, "")
      },
    },
  ],
  optimizeDeps: {
    // Let Vite handle the local ELK wrapper's worker URL outside esbuild.
    exclude: ["elkjs/lib/elk.bundled.js"],
    include: ["elkjs/lib/elk-api.js"],
  },
  resolve: {
    dedupe: ["katex"],
    alias: {
      "elkjs/lib/elk.bundled.js": fileURLToPath(new URL("./src/features/editor/elkWorker.ts", import.meta.url)),
    },
  },
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    watch: {
      ignored: ["**/src-tauri/**"],
    },
  },
  envPrefix: ["VITE_", "TAURI_"],
  build: {
    target: "esnext",
    rollupOptions: {
      output: {
        onlyExplicitManualChunks: true,
        manualChunks(id, { getModuleInfo }) {
          if (id === "\0virtual:diagram-grammars") return "diagram-grammars"
          const dependency = id.split("/node_modules/").pop()
          if (!dependency || dependency === id) return
          if (dependency.startsWith("@mermaid-js/parser/") && getModuleInfo(id)?.code?.includes("loadGrammarFromJson(")) return "diagram-parser"
          if (dependency === "mermaid/dist/mermaid.core.mjs") return "mermaid-api"
          // Leave optional language packs in their own on-demand chunks.
          if (/^(@codemirror\/(state|view|commands|language|autocomplete|search)|style-mod|w3c-keyname|crelt)\//.test(dependency)) return "codemirror"
          if (/^@lezer\/(common|lr|highlight|markdown)\//.test(dependency)) return "lezer"
          if (/^(react|react-dom|scheduler)\//.test(dependency)) return "react"
          if (/^(markdown-it|entities|linkify-it|mdurl|uc.micro|punycode.js)\//.test(dependency)) return "markdown"
          if (/^(d3-|dompurify|lodash-es|uuid|ts-dedent|@braintree|@csstools|@zenuml|@upsetjs|@dagrejs|marked|es-toolkit|roughjs|khroma|stylis|@iconify|dayjs)/.test(dependency)) return "diagram-utils"
        },
      },
    },
    sourcemap: !!process.env.TAURI_ENV_DEBUG,
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.{ts,tsx}"],
    // Keep real file contents for `?raw` CSS imports such as KaTeX's stylesheet.
    css: {
      include: [/katex\.min\.css/],
    },
  },
})
