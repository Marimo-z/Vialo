/** @vitest-environment jsdom */
import { expect, it } from "vitest"
import { sanitizePreviewHtml } from "./htmlPreview"

it("keeps centered README chrome and drops scripts", () => {
  const html = sanitizePreviewHtml(`<p align="center" onclick="alert(1)">
  <img src="logo.svg" alt="Vialo" width="96" />
  <script>bad()</script>
  <a href="javascript:alert(1)">x</a>
  <a href="#features">Features</a>
</p>`)
  expect(html).toContain('src="logo.svg"')
  expect(html).toContain('alt="Vialo"')
  expect(html).toContain('href="#features"')
  expect(html).toContain("text-align: center")
  expect(html).not.toContain("script")
  expect(html).not.toContain("onclick")
  expect(html).not.toContain("javascript:")
})

it("cleans nested content before unwrapping and excludes foreign namespaces", () => {
  const html = sanitizePreviewHtml('<section><strong title="ok">text</strong><svg></svg><math></math></section>')
  expect(html).toBe('<strong title="ok">text</strong>')
})

it("filters attributes on children of unsupported containers", () => {
  expect(sanitizePreviewHtml('<section><span style="color:red">text</span></section>')).toBe("<span>text</span>")
})
