"""Measure Edge against a local Vite preview using the mock workspace."""
import sys
import json
from playwright.sync_api import sync_playwright, expect
from workspace_fixture import bridge

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge",headless=True)
    samples = [(str(n)+" bytes", ("vialo "*16+"abc\n")*(n//100)) for n in (100_000,1_000_000)]
    if "--mixed" in sys.argv:
        block = ("## Section\n\n" + ("Mixed **bold** text and [links](guide.md) "*20+"\n\n")*12 +
                 "| A | B |\n| --- | --- |\n| 1 | 2 |\n\n~~~js\nconst a = 1\n~~~\n\n$E=mc^2$\n\n")
        samples.append(("mixed 1 MB", ("First paragraph\n\n"+block*110)[:1_000_000]))
    for size, text in samples:
        page=browser.new_page(locale="zh-CN")
        page.add_init_script(bridge.replace("const text = [","const text = "+json.dumps(text)+"; const unused = ["))
        page.goto(sys.argv[1])
        page.evaluate("window.__startWorkspace()")
        page.get_by_role("button",name="打开文件",exact=True).click()
        editor=page.locator(".cm-content")
        expect(editor).to_be_visible(timeout=30000)
        editor.focus()
        page.keyboard.press("Control+Home")
        page.evaluate("""() => {
          window.samples = []
          document.addEventListener('keydown',e=>{
            if(e.key==='x'){
              const t=performance.now()
              requestAnimationFrame(()=>samples.push(performance.now()-t))
            }
          },true)
        }""")
        for i in range(100):
            page.keyboard.press("x")
            page.wait_for_function("n=>samples.length>=n",arg=i+1)
        print(size,"input to frame p95 ms:",sorted(page.evaluate("samples"))[94],flush=True)
        page.keyboard.press("Control+Shift+Backslash")
        page.wait_for_selector(".preview-article p",timeout=60000)
        editor.focus()
        page.keyboard.press("Control+Home")
        page.evaluate("""() => {
          const article=document.querySelector('.preview-article')
          document.addEventListener('keydown',()=>{
            const t=performance.now()
            const observer=new MutationObserver(()=>{
              if(article.textContent.trimStart().startsWith('z')){
                window.elapsed=performance.now()-t
                observer.disconnect()
              }
            })
            observer.observe(article,{childList:true,subtree:true,characterData:true})
          },{capture:true,once:true})
        }""")
        page.keyboard.press("z")
        page.wait_for_function("window.elapsed!==undefined",timeout=60000)
        print(size,"preview single sample ms:",page.evaluate("elapsed"),flush=True)
        page.close()
    browser.close()
