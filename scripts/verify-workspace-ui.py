"""Windows/Edge UI smoke test. Start Vite dev or preview, then run:
python scripts/verify-workspace-ui.py http://localhost:1420 <screenshot-directory>
Uses an isolated browser context and substitutes the native file/settings bridge.
"""
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


url, output = sys.argv[1:]
out = Path(output)
out.mkdir(parents=True, exist_ok=True)
bridge = """
  window.__testSettingsGate = new Promise(resolve => window.__startWorkspace = resolve);
  const root = 'C:/写作手记';
  const path = root + '/阅读与写作.md';
  const text = [
    '# 阅读与写作', '', '## 一、把注意力留给文字', '',
    '一篇笔记从一个句子开始。写下观察、保留疑问，再用标题和段落慢慢理清思路。', '',
    '> 让工具退到纸张边缘，让想法留在视线中央。', '',
    '## 二、整理线索', '', '- 为段落添加小标题', '- 用 **强调** 标出关键结论', '',
    '## 三、留待明日', '', '记下下一步要验证的问题。'
  ].join('\\n');
  window.__TAURI_INTERNALS__ = {
    metadata: {currentWindow:{label:'main'}, currentWebview:{label:'main'}},
    transformCallback: () => 1,
    invoke: async (cmd) => {
      if (cmd === 'load_settings') {
        await window.__testSettingsGate;
        return {locale:'zh',theme:'system',sidebarWidth:260, aiPanelWidth:360, recentRoots:[],openTabs:[]};
      }
      if (cmd === 'recover_drafts' || cmd === 'take_pending_open_files') return [];
      if (cmd === 'load_ai_config') return {providers:[], activeProviderId:null};
      if (cmd === 'read_note') return {text:'---\\ntags: [计划]\\n---\\n[阅读](阅读与写作.md)', lineEnding:'lf'};
      if (cmd === 'list_dir') return [{name:'阅读与写作.md', path, isDir:false},{name:'指南.md',path:root+'/指南.md',isDir:false}];
      if (cmd === 'pick_markdown_file') return {text, path, root, rootChanged:true, lineEnding:'lf'};
    },
    convertFileSrc: value => value,
  };
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = {unregisterListener() {}};
"""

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
    for palette in ("paper", "pure", "sage", "dusk", "ocean", "ink"):
        page.locator("html").evaluate("(el,p) => el.dataset.palette=p", palette)
        for width in (1120, 800):
            page.set_viewport_size({"width":width, "height":720})
            for zoom in (1, 1.5):
                page.evaluate("z => document.body.style.zoom=z", zoom)
                expect(editor).to_be_visible()
                assert page.locator(".statusbar").evaluate("el => el.scrollWidth <= el.clientWidth + 1"), (palette,width,zoom)
                page.screenshot(path=out / f"{palette}-{width}-{zoom}.png")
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
    page.keyboard.press("Control+Shift+a")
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
