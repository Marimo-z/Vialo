"""Run against a production preview to exercise lazy diagram chunks and WebView fonts."""
import json
import sys

from playwright.sync_api import expect, sync_playwright

from workspace_fixture import bridge

note = """# Rendering test

Inline $x^2+1$ math

```mermaid
pie
    "A" : 40
    "B" : 60
```

```mermaid
---
config:
  layout: elk
---
flowchart LR
  A --> B
```

End
"""

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    page = browser.new_page(locale="zh-CN")
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.add_init_script(bridge.replace("return {text, path, root", "return {text:" + json.dumps(note) + ", path, root"))
    page.goto(sys.argv[1])
    page.evaluate("window.__startWorkspace()")
    page.get_by_role("button", name="打开文件", exact=True).click()
    editor = page.locator(".cm-content")
    editor.focus()
    page.keyboard.press("Control+End")
    expect(page.locator(".katex").first).to_be_visible()
    expect(page.locator(".vp-mermaid svg").nth(1)).to_be_visible(timeout=15000)
    expect(page.locator(".vp-mermaid .node").first).to_be_visible()
    assert page.evaluate("""async () => {
        await document.fonts.ready
        return [...document.fonts].some(font => font.family.startsWith("KaTeX") && font.status === "loaded")
    }""")
    page.keyboard.press("Control+Shift+Backslash")
    expect(page.locator(".preview-article .vp-mermaid svg").nth(1)).to_be_visible(timeout=15000)
    assert not errors, errors
    browser.close()
print("PASS: math fonts, pie chart, ELK layout and split preview")
