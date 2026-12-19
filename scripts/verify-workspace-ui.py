"""Windows/Edge UI smoke test. Start Vite dev or preview, then run:
python scripts/verify-workspace-ui.py http://localhost:1420 <screenshot-directory>
Uses an isolated browser context and substitutes the native file/settings bridge.
"""
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


url, output = sys.argv[1:]
out = Path(output)
out.mkdir(parents=True, exist_ok=True)
from workspace_fixture import bridge

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge", headless=True)
    # First paint must not depend on loading a React/Vite script. Check a
    # cached preference that differs from the OS, not just system dark mode.
    cold = browser.new_page(color_scheme="light", locale="zh-CN")
    cold.add_init_script("localStorage.setItem('vialo.boot.theme','dark'); localStorage.setItem('vialo.boot.locale','en');")
    cold.route("**/*", lambda route: route.abort() if route.request.resource_type == "script" else route.continue_())
    cold.goto(url)
    expect(cold.locator("#launch-screen")).to_be_visible()
    expect(cold.locator("html")).to_have_attribute("lang", "en")
    expect(cold.locator("html")).to_have_attribute("data-theme", "dark")
    assert cold.locator("#launch-screen").evaluate("n => getComputedStyle(n).position") == "fixed"
    cold.close()
    page = browser.new_page(viewport={"width": 1120, "height": 720}, locale="zh-CN", color_scheme="light")
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.add_init_script(bridge)
    page.goto(url)
    launch = page.locator("#launch-screen")
    expect(launch).to_be_visible()
    expect(page.locator("html")).to_have_attribute("lang", "zh-CN")
    assert launch.evaluate("n => getComputedStyle(n.querySelector('.launch-liquid')).animationName") == "launch-liquid"
    page.evaluate("document.fonts.ready")
    page.screenshot(path=out / "launch.png")
    page.evaluate("window.__startWorkspace()")
    expect(launch).to_have_count(0)
    welcome = page.locator(".welcome")
    expect(welcome.locator("button")).to_have_count(3)
    page.screenshot(path=out / "welcome.png")
    welcome.get_by_role("button", name="打开文件", exact=True).click()
    editor = page.locator(".cm-content")
    expect(editor).to_contain_text("阅读与写作")
    page.locator(".sidebar-tabs").get_by_role("button", name="大纲").click()
    # Put the caret in prose so the heading can be seen as the reader sees it.
    editor.get_by_text("记下下一步要验证的问题。", exact=True).click()
    page.locator(".cm-scroller").evaluate("n => n.scrollTop = 0")
    page.screenshot(path=out / "workspace.png")
    # Keep the document and selection fixed across all palette/width/scale combinations.
    original = page.locator("html").get_attribute("data-palette")
    original_theme = page.locator("html").get_attribute("data-theme")
    for palette in ("paper", "pure", "sage", "dusk", "ocean", "ink"):
        page.locator("html").evaluate("(el,t) => el.dataset.theme=t", "dark" if palette in ("dusk","ocean","ink") else "light")
        page.locator("html").evaluate("(el,p) => el.dataset.palette=p", palette)
        contrast = page.locator("html").evaluate("""el => {
          const style = getComputedStyle(el)
          function luminance(key) {
            const hex = style.getPropertyValue(key).trim()
            const rgb = hex.slice(1).match(/../g).map(pair => parseInt(pair,16)/255)
            const [r,g,b] = rgb.map(c=>c<=0.04045?c/12.92:Math.pow((c+0.055)/1.055,2.4))
            return 0.2126*r + 0.7152*g + 0.0722*b
          }
          const a=luminance("--ink"), b=luminance("--paper")
          return (Math.max(a,b)+0.05)/(Math.min(a,b)+0.05)
        }""")
        assert contrast >= 4.5, (palette, contrast)
        print(palette, "text contrast", round(contrast,2))
        for width in (1120, 800):
            page.set_viewport_size({"width":width, "height":720})
            for zoom in (1, 1.5):
                page.evaluate("z => document.body.style.zoom=z", zoom)
                expect(editor).to_be_visible()
                assert page.locator(".statusbar").evaluate("el => el.scrollWidth <= el.clientWidth + 1"), (palette,width,zoom)
                page.screenshot(path=out / f"{palette}-{width}-{zoom}.png")
    page.locator("html").evaluate("(el,t) => el.dataset.theme=t", original_theme)
    page.evaluate("document.body.style.zoom=''")
    page.locator("html").evaluate("(el,p) => p ? el.dataset.palette=p : delete el.dataset.palette", original)
    page.set_viewport_size({"width":1120, "height":720})

    page.keyboard.press("Control+Shift+p")
    palette = page.get_by_role("dialog", name="命令面板")
    expect(palette.get_by_role("combobox")).to_be_focused()
    page.keyboard.press("Control+Shift+b")
    assert page.get_by_role("separator", name="侧栏").is_visible()
    for _ in range(4):
        page.keyboard.press("Tab")
        assert palette.evaluate("n => n.contains(document.activeElement)")
    page.keyboard.press("Escape")
    expect(editor).to_be_focused()
    page.keyboard.press("Control+Shift+Backslash")
    expect(page.locator(".preview-article h1")).to_have_text("阅读与写作")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.keyboard.press("Control+Shift+Backslash")
    expect(page.locator(".preview-pane")).to_have_count(0)

    left = page.get_by_role("separator", name="侧栏")
    left.focus()
    page.keyboard.press("ArrowRight")
    expect(left).to_have_attribute("aria-valuenow", "276")
    left.dblclick()
    expect(left).to_have_attribute("aria-valuenow", "260")
    box = left.bounding_box()
    x, y = box["x"] + box["width"] / 2, box["y"] + 40
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x + 80, y, steps=4)
    page.mouse.up()
    expect(left).to_have_attribute("aria-valuenow", "340")
    assert not page.locator("body").evaluate("n => n.classList.contains('is-resizing')")
    expect(page.locator(".format-toolbar")).to_be_visible()
    expect(page.locator("#ai-panel")).to_be_visible()
    page.locator(".ai-tool-trigger").click()
    page.locator("#aiTranslate").click()
    language = page.locator(".translation select")
    language.select_option(label="日本語")
    page.locator(".translation .tool-primary").click()
    expect(page.locator(".ai-composer textarea")).to_have_value(re.compile("日本語"))
    page.locator(".ai-tool-trigger").click()
    page.locator("#aiTranslate").click()
    expect(language).to_have_value("日本語")
    page.keyboard.press("Escape")
    page.locator(".ai-tool-trigger").click()
    page.locator("#aiReferences").click()
    picker = page.locator(".reference-picker input")
    expect(picker).to_be_visible()
    assert picker.bounding_box()["width"] >= 220
    picker.fill("指南")
    expect(page.locator(".reference-picker select")).to_be_enabled()
    picker.press("Enter")
    expect(page.locator(".reference-list textarea")).to_have_count(1)
    page.locator(".reference-list textarea").fill("仅保留这一段")
    picker.fill("阅读")
    picker.press("Enter")
    expect(page.locator(".reference-list textarea")).to_have_count(2)
    expect(page.locator(".reference-list textarea").first).to_have_value("仅保留这一段")
    page.keyboard.press("Escape")
    page.set_viewport_size({"width": 860, "height": 560})
    right = page.get_by_role("separator", name="AI 面板")
    expect(right).to_be_visible()
    right.focus()
    page.keyboard.press("Home")
    expect(right).to_have_attribute("aria-valuenow", "280")
    assert page.locator(".workspace").bounding_box()["width"] >= 319
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.emulate_media(color_scheme="dark", reduced_motion="reduce")
    expect(page.locator("html")).to_have_attribute("data-theme", "dark")
    page.reload()
    expect(launch).to_be_visible()
    assert launch.evaluate("n => getComputedStyle(n.querySelector('.launch-liquid')).animationName") == "none"
    page.evaluate("window.__startWorkspace()")
    expect(launch).to_have_count(0)
    expect(welcome).to_be_visible()
    page.set_viewport_size({"width": 1120, "height": 720})
    welcome.get_by_role("button", name="打开文件", exact=True).click()
    expect(editor).to_contain_text("阅读与写作")
    editor.get_by_text("记下下一步要验证的问题。", exact=True).click()
    page.locator(".cm-scroller").evaluate("n => n.scrollTop = 0")
    page.screenshot(path=out / "workspace-dark.png")
    page.locator(".knowledge summary").click()
    expect(page.locator(".knowledge")).to_contain_text("#计划")
    expect(page.locator(".knowledge")).to_contain_text("反向引用 · 1")
    page.locator(".knowledge summary").click()
    editor.click()
    page.keyboard.press("Control+End")
    page.keyboard.press("Enter")
    page.keyboard.type("[[")
    expect(page.locator(".cm-tooltip-autocomplete")).to_contain_text("指南")
    page.locator(".cm-completionLabel").first.click()
    expect(editor).to_contain_text("指南")
    page.keyboard.press("Control+Shift+Backslash")
    expect(page.locator(".preview-article a").filter(has_text="指南")).to_have_attribute("href", "%E6%8C%87%E5%8D%97.md")
    assert not errors, errors
    browser.close()
print("PASS: pre-bundle splash, reduced motion, welcome actions, light/dark editor, palette focus, split preview, keyboard/pointer resizing, narrow two-panel layout.")
