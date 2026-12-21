/** @vitest-environment jsdom */
import { describe, expect, it } from "vitest"
import { parseOutline } from "../editor/outline"
import { buildExportDocument } from "./html"
import { renderMarkdown } from "./markdown"

const source = [
  "---", "title: hidden", "[TOC]", "# YAML", "---", "Intro", "[TOC]", "# 安装",
  "```math", "x", "```", "安装", "----", "$$", "# 不是标题", "$$", "",
  "```md", "# 围栏", "[TOC]", "```", "", "    # 缩进", "    [TOC]", "",
  "## <img onerror=oops> 与 `API`", "[跳转](#安装-1)", "[TOC]",
].join("\n")

describe("rendered TOCs", () => {
  for (const mode of ["preview", "standalone", "bare"] as const) {
    it(`publishes each ${mode} TOC as native links to the same heading index`, async () => {
      const html = mode === "preview" ? renderMarkdown(source) : (await buildExportDocument({
        markdown: source, title: "Test", bare: mode === "bare", resolveImage: async (src) => ({ src }),
      })).html
      const doc = new DOMParser().parseFromString(html, "text/html")
      const headings = parseOutline(source).headings
      expect(headings.map(({ text }) => text)).toEqual(["安装", "安装", "<img onerror=oops> 与 API"])
      expect(doc.querySelectorAll("nav.vp-toc")).toHaveLength(2)
      for (const nav of doc.querySelectorAll("nav")) {
        expect(nav.querySelector("li ul")).not.toBeNull()
        expect(nav.querySelector("img")).toBeNull()
        expect([...nav.querySelectorAll("a")].map((link) => {
          const target = doc.getElementById(link.getAttribute("href")!.slice(1))
          return [target?.id, link.textContent]
        })).toEqual(headings.map(({ slug, text }) => [slug, text]))
      }
      expect(doc.querySelector("[onerror]")).toBeNull()
      expect(doc.querySelector("h2")?.id).toBe("安装-1")
      expect(doc.getElementById("img-onerroroops-与-api")?.innerHTML).toBe("<img> 与 <code>API</code>")
      expect(doc.querySelector("code.language-md")?.textContent).toContain("[TOC]")
    })
  }
})
