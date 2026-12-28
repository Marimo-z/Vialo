"""Exercise the image tab and internal drag with the native bridge stubbed."""
import sys
from playwright.sync_api import sync_playwright, expect
from workspace_fixture import bridge

fixture = bridge.replace("invoke: async (cmd,args) => {", """invoke: async (cmd,args) => {
  const photo = root + '/图 (1).svg'
  if (cmd === 'list_dir') return [path,photo,root+'/图 (2).png'].map(path=>({name:path.split('/').pop(),path,isDir:false}))
  if (cmd === 'preview_image') return [photo,1024]
  if (cmd === 'expose_image') return photo
  if (cmd === 'write_note') {window.saved = args.text; return}
""").replace('convertFileSrc: value => value', """convertFileSrc: value => 'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><circle cx="600" cy="400" r="360" fill="teal"/></svg>')""")

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge", headless=True)
    page = browser.new_page(locale="zh-CN")
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.set_default_timeout(20000)
    page.add_init_script(fixture)
    page.goto(sys.argv[1])
    page.evaluate("window.__startWorkspace()")
    page.get_by_role("button", name="打开文件", exact=True).click()
    photo = page.locator('.tree-main[data-path$=".svg"]')
    editor = page.locator(".cm-content")
    expect(editor).to_be_editable()
    photo.click()
    stage = page.locator(".image-stage")
    expect(stage.locator("img")).to_be_visible()
    expect(page.locator(".image-preview footer")).to_contain_text("1200 × 800")
    page.keyboard.press("ArrowRight")
    expect(page.locator(".tab.is-active")).to_contain_text("图 (2).png")
    expect(page.locator(".tab-name")).to_have_count(2)
    page.keyboard.press("ArrowLeft")
    expect(page.locator(".tab.is-active")).to_contain_text("图 (1).svg")
    expect(stage.locator("img")).to_be_visible()
    for mod in ("Control", "Meta"):
        page.locator(".tab.is-active .tab-close").click()
        expect(page.locator(".tab-name")).to_have_count(1)
        page.keyboard.press(mod + "+Shift+t")
        expect(stage.locator("img")).to_be_visible()
        expect(page.locator(".tab-name")).to_have_count(2)
    page.evaluate("navigator.clipboard.writeText = async value => { window.copied = value }")
    stage.click(button="right")
    page.get_by_text("复制相对路径", exact=True).click()
    assert page.evaluate("window.copied") == "图 (1).svg"
    stage.dblclick()
    expect(page.locator(".image-tools output")).to_have_text("100%")
    page.keyboard.press("Control+=")
    expect(page.locator(".image-tools output")).to_have_text("125%")
    box = stage.bounding_box()
    start = stage.locator("img").bounding_box()["x"]
    page.mouse.move(box["x"] + 50, box["y"] + 50)
    page.mouse.down()
    page.mouse.move(box["x"] + 100, box["y"] + 50, steps=5)
    page.mouse.up()
    assert abs(stage.locator("img").bounding_box()["x"] - start - 50) < 1
    page.mouse.wheel(0, -100)
    expect(page.locator(".image-tools output")).not_to_have_text("125%")
    page.keyboard.press("Meta+0")
    page.get_by_title("实际大小").click()
    page.keyboard.press("Meta+=")
    expect(page.locator(".image-tools output")).to_have_text("125%")
    page.locator('.tree-main[data-path$=".md"]').click()
    expect(editor).to_be_editable()
    photo.drag_to(editor, target_position={"x": 100, "y": 25})
    page.keyboard.press("Control+s")
    page.wait_for_function("window.saved?.includes('![图 (1)](')")
    assert "%20%281%29.svg" in page.evaluate("window.saved")
    page.keyboard.press("Control+End")
    inline = page.locator(".vp-figure img").first
    expect(inline).to_be_visible()
    inline.click(button="right")
    expect(page.get_by_text("在新标签页中预览", exact=True)).to_be_visible()
    page.keyboard.press("Escape")
    inline.dblclick()
    expect(page.locator(".image-tools output")).to_have_text("125%")
    expect(page.locator(".tab-name")).to_have_count(2)
    page.locator('.tree-main[data-path$=".md"]').click()
    editor.focus()
    page.keyboard.press("Control+z")
    expect(page.locator(".vp-figure img")).to_have_count(0)
    page.keyboard.press("Control+,")
    page.locator(".settings-nav").get_by_text("图像", exact=True).click()
    page.get_by_role("checkbox", name="在文件列表中显示图片").click()
    expect(photo).to_have_count(0)
    assert not errors, errors
    print("PASS: image navigation, reopen, relative paths, zoom, Markdown drop, inline preview, tab reuse and undo")
    browser.close()
