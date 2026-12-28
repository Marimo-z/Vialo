"""Run against Vite or a served dist: python scripts/verify-history.py URL screenshot-dir"""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from workspace_fixture import bridge

url, output = sys.argv[1:]
out = Path(output)
out.mkdir(parents=True, exist_ok=True)
fixture = bridge.replace("if (cmd === 'load_settings')", r"""
  if (cmd === 'note_history' || cmd === 'history_text') {
    const times = window.empty ? [] : [1797667200000, 1797663600000, 1797562800000]
    if (args.preview) return 2
    if (args.settings) window.savedLimits = args.settings
    if (args.time === times[1]) await new Promise(resolve => setTimeout(resolve, 350))
    if (args.time && window.expired) throw Error("expired")
    const old = text.replace("一个句子", "一段文字").replace("明日", "明天")
    if (cmd === 'history_text') return args.time === times[0] ? old : args.time === times[1] ? "older" : "first draft"
    return {times, named: [], limits: window.savedLimits || {days:30,count:50,mb:512},
      text: !times.length ? null : !args.time || args.time === times[0] ? old : args.time === times[1] ? "older" : "first draft"}
  }
  if (cmd === 'load_settings')""")

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge", headless=True)
    page = browser.new_page(locale="zh-CN", viewport={"width": 1120, "height": 760})
    page.set_default_timeout(4000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.add_init_script(fixture)
    page.goto(url)
    page.evaluate("window.__startWorkspace()")
    page.get_by_role("button", name="打开文件", exact=True).click()
    entry = page.locator(".status-right .history-trigger")
    expect(page.locator(".history-trigger + .status-chip")).to_be_visible()
    entry.click()
    dialog = page.locator(".version-history")
    preview = dialog.locator("pre")
    restore = dialog.get_by_text("恢复为新草稿")
    dialog.get_by_text("版本原文").click()
    expect(preview).to_contain_text("一段文字")
    dialog.get_by_text("与当前对比").click()
    expect(preview.locator("del").first).to_be_visible()
    expect(preview.locator("ins").first).to_be_visible()
    dialog.screenshot(path=out / "compare.png")
    dialog.get_by_role("button", name="下一处差异").click()
    expect(preview.locator("[data-current]")).to_contain_text("天")
    dialog.get_by_role("button", name="上一处差异").click()
    expect(preview.locator("[data-current]")).to_contain_text("句子")
    dialog.get_by_text("版本原文").click()
    radios = dialog.get_by_role("radio")
    radios.first.focus()
    page.keyboard.press("ArrowDown")
    expect(restore).to_be_disabled()
    page.keyboard.press("ArrowDown")
    page.wait_for_timeout(420)
    dialog.get_by_text("版本原文").click()
    expect(preview).to_have_text("first draft")
    dialog.get_by_text("保留设置").click()
    dialog.locator("input[name=days]").fill("15")
    dialog.get_by_text("应用设置").click()
    expect(dialog.get_by_role("status")).to_contain_text("预计清理 2 个快照")
    page.keyboard.press("Escape")
    expect(dialog.locator("input[name=days]")).to_be_enabled()
    assert not page.evaluate("window.savedLimits")
    dialog.get_by_text("应用设置").click()
    dialog.get_by_text("确认应用").click()
    dialog.get_by_text("版本原文").click()
    expect(preview).to_contain_text("一段文字")
    assert page.evaluate("window.savedLimits.days") == 15
    page.evaluate("window.expired=true")
    radios.last.click()
    expect(dialog.get_by_role("alert")).to_be_visible()
    expect(restore).to_be_disabled()
    page.evaluate("window.expired=false")
    dialog.get_by_text("重新加载").click()
    dialog.get_by_text("版本原文").click()
    expect(preview).to_contain_text("一段文字")
    page.keyboard.press("Escape")
    expect(dialog).not_to_be_visible()
    page.evaluate("window.empty=true")
    entry.click()
    expect(dialog).to_contain_text("暂无历史快照")
    expect(restore).to_be_disabled()
    page.keyboard.press("Escape")
    page.evaluate("window.empty=false;document.documentElement.dataset.theme='dark';document.documentElement.dataset.palette='ink'")
    page.set_viewport_size({"width": 480, "height": 640})
    entry.click()
    dialog.get_by_text("版本原文").click()
    expect(preview).to_contain_text("一段文字")
    assert dialog.evaluate("el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight")
    dialog.screenshot(path=out / "compact.png")
    dialog.locator(".history-back").click()
    radios.last.click()
    dialog.get_by_text("版本原文").click()
    expect(preview).to_have_text("first draft")
    restore.click()
    expect(page.locator(".cm-content")).to_contain_text("first draft")
    entry.click()
    expect(dialog).to_contain_text("请先另存文档")
    assert not errors, errors
    browser.close()
    print("PASS: history, diff, stale response, settings, expired, empty and draft recovery")
