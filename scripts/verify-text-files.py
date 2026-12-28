"""Run against the Vite preview URL with an isolated native bridge."""
import sys
from playwright.sync_api import sync_playwright, expect
from workspace_fixture import bridge

fixture = bridge.replace("invoke: async (cmd,args) => {", """invoke: async (cmd,args) => {
  if (cmd === 'list_dir') return ['写作.md','会议.txt'].map(name=>({name,path:root+'/'+name,isDir:false}));
  if (cmd === 'read_note') return {text:'1. 记录',lineEnding:'lf',encoding:'utf8'};
  if (cmd === 'write_note') { (window.writes ??= []).push(args); return; }
  if (cmd === 'pick_markdown_file' && window.viewer)
    return {text:'INFO: ready',path:root+'/server.log',root,rootChanged:false,lineEnding:'lf'};
""").replace('阅读与写作.md', '写作.md')

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge", headless=True)
    page = browser.new_page(locale="zh-CN")
    page.set_default_timeout(6000)
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.add_init_script(fixture)
    page.goto(sys.argv[1])
    page.evaluate("window.__startWorkspace()")
    page.get_by_role("button", name="打开文件", exact=True).click()
    page.locator('.tree-main[data-path$=".txt"]').click()
    icons = page.locator(".tree-main .tree-icon")
    expect(icons).to_have_count(2)
    assert icons.evaluate_all("""els => els[0].firstElementChild.outerHTML === els[1].firstElementChild.outerHTML
       && els[0].lastElementChild.outerHTML !== els[1].lastElementChild.outerHTML""")
    editor = page.locator(".is-plain .cm-content")
    expect(editor).to_be_editable()
    picker = page.locator(".status-encoding")
    menu = page.locator(".encoding-menu")
    picker.click()
    expect(menu.locator(".encoding-list button")).to_have_count(12)
    expect(menu.locator("[aria-current=true]")).to_contain_text("UTF-8")
    page.keyboard.press("ArrowDown")
    page.keyboard.press("ArrowRight")
    expect(menu.locator(".encoding-actions button").last).to_have_attribute("aria-pressed", "true")
    page.keyboard.press("Escape")
    expect(picker).to_be_focused()
    editor.focus()
    page.keyboard.press("Control+End")
    page.keyboard.press("Enter")
    page.keyboard.insert_text("# 原文")
    page.keyboard.press("Control+s")
    page.wait_for_function("window.writes?.length > 0")
    assert page.evaluate("window.writes.at(-1).text") == "1. 记录\n# 原文"
    page.evaluate("window.viewer=true")
    page.keyboard.press("Control+o")
    expect(editor).to_have_text("INFO: ready")
    expect(editor).not_to_be_editable()
    picker.click()
    expect(menu.locator(".encoding-actions span")).to_be_visible()
    expect(menu.locator(".encoding-actions button")).to_have_count(0)
    page.keyboard.press("Escape")
    editor.focus()
    page.keyboard.press("Control+s")
    page.keyboard.press("Control+f")
    expect(page.locator("input:focus")).to_be_visible()
    page.keyboard.press("Escape")
    assert page.evaluate("window.writes.length") == 1
    page.locator('.tree-main[data-path$=".md"]').click()
    expect(page.locator(".is-live .cm-content")).to_be_editable()
    assert not errors, errors
    print("PASS: file icons, plain editing, save, read-only find and Markdown switch")
    browser.close()
