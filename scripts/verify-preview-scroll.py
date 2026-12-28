"""Check two-way split scrolling in Edge with the native bridge stubbed."""
import sys
from playwright.sync_api import sync_playwright, expect
from workspace_fixture import bridge

fixture = bridge.replace("if (cmd === 'read_note')", "if (cmd === 'expose_image') return args.path; if (cmd === 'read_note')").replace("const text = [", r"""
  const text = Array.from({length: 80}, (_, i) => [
    '## Section ' + i, '', '正文段落内容。'.repeat(35), '',
    '| A | B |', '|---|---|', '| 1 | 2 |', '',
    '![photo](sample.png)', '', 'Second paragraph. '.repeat(18), ''
  ].join('\n')).join('\n')
  const unused = [
""").replace('convertFileSrc: value => value', """convertFileSrc: value =>
  'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="190"/>')""")

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge", headless=True)
    page = browser.new_page(locale="zh-CN", viewport={"width":1440, "height":810})
    page.add_init_script(fixture)
    page.goto(sys.argv[1])
    page.evaluate("window.__startWorkspace()")
    page.get_by_role("button", name="打开文件", exact=True).click()
    expect(page.locator(".cm-content")).to_be_visible(timeout=20000)
    page.keyboard.press("Control+Shift+Backslash")
    page.wait_for_selector(".preview-article table")
    page.wait_for_function("document.querySelector('.preview-article img')?.naturalWidth === 400", timeout=5000)
    toggle = page.locator(".preview-sync-toggle")
    toggle.click()
    page.wait_for_timeout(500)
    page.evaluate("""() => {
      window.reads = 0
      const rect = Element.prototype.getBoundingClientRect
      Element.prototype.getBoundingClientRect = function() {
        if (this.hasAttribute('data-preview-line') || this.matches('.preview-pane')) reads++
        return rect.call(this)
      }
      window.leftPane = document.querySelector('.cm-scroller')
      window.rightPane = document.querySelector('.preview-pane')
      window.tick = () => new Promise(requestAnimationFrame)
      window.runScroll = async (source, other) => {
        source.dispatchEvent(new WheelEvent('wheel'))
        reads = 0
        const pos = [], times = []
        for (let i=1; i<=100; i++) {
          source.scrollTop = i*24
          times.push(await tick())
          pos.push(other.scrollTop)
        }
        await tick(); await tick()
        const step = pos.slice(1).map((p,i)=>p-pos[i])
        const intervals = times.slice(1).map((t,i)=>t-times[i]).sort((a,b)=>a-b)
        return {reads, reverse:step.filter(d=>d < -1).length, still:step.filter(d=>!d).length,
          p95:Math.round(intervals[94]), end:other.scrollTop}
      }
    }""")
    for a,b in [('leftPane','rightPane'),('rightPane','leftPane')]:
        result = page.evaluate(f'runScroll({a},{b})')
        print(a, result, flush=True)
        assert result["reads"] < 300 and result["reverse"] == 0 and result["end"] > 0
        page.evaluate(f'{a}.scrollTop={a}.scrollHeight')
        page.wait_for_timeout(300)
        assert page.evaluate(f'{b}.scrollHeight-{b}.clientHeight-{b}.scrollTop < 2')
        page.evaluate(f'{a}.scrollTop=0')
        page.wait_for_timeout(300)
        assert page.evaluate(f'{b}.scrollTop < 2')
    # Real wheel input should take over without a click or an echo from the follower.
    page.locator(".cm-scroller").hover()
    page.mouse.wheel(0, 650)
    page.wait_for_function("rightPane.scrollTop > 100")
    page.wait_for_timeout(250)
    before = page.evaluate("leftPane.scrollTop")
    page.locator(".preview-pane").hover()
    page.mouse.wheel(0, -300)
    page.wait_for_function("before => leftPane.scrollTop < before - 10", arg=before)
    page.wait_for_timeout(300)
    toggle.click()
    page.wait_for_timeout(150)
    before = page.evaluate("rightPane.scrollTop")
    page.evaluate("leftPane.scrollTop += 800")
    page.wait_for_timeout(250)
    assert abs(page.evaluate("rightPane.scrollTop") - before) < 2
    browser.close()
