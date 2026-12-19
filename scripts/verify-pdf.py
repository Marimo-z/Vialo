"""Windows smoke test: start Vite (dev or preview), install playwright and pymupdf in Python,
then run: python scripts/verify-pdf.py http://localhost:1420 output.pdf

Runs the real frontend in Edge; only the native file chooser/asset bridge and
the manual print dialog are substituted. Checks the PDF, not a screenshot.
"""
import json
import re
import sys
from pathlib import Path

import pymupdf
from playwright.sync_api import sync_playwright


root = Path(__file__).resolve().parents[1]
sample = root / "pdf-check.md"
markdown = r"""# 格式展示

<p align="center">
  <img src="./src/assets/brand/vialo-mark.svg" alt="Vialo" />
</p>

$$
\sum_{i=1}^{n} i = \frac{n(n+1)}{2}
$$

$$
\int_0^1 x^2 \, dx = \frac{1}{3}
$$

| 校验编号 | 排版检查项 | 样本文字 |
| --- | --- | --- |
"""
markdown += "".join(
    f"| V-{i:03} | 检测{i:03} | 验证跨页表格中的中文内容完整显示，表头重复且行内文字不拆分。 |\n"
    for i in range(1, 41)
)
markdown += "\n跨页校验结束\n"
url, output = sys.argv[1:]
note = dict(text=markdown, lineEnding="lf",
            path=str(sample), root=str(root), rootChanged=True)

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge", headless=True)
    page = browser.new_page(locale="zh-CN")
    # Serve exactly the sample's actual local asset, also when testing a built bundle.
    page.route("**/__pdf_sample__/src/assets/brand/vialo-mark.svg",
               lambda route: route.fulfill(path=root / "src/assets/brand/vialo-mark.svg", content_type="image/svg+xml"))
    page.add_init_script("""
      const note = NOTE;
      window.__TAURI_INTERNALS__ = {
        metadata: {currentWindow: {label:'main'}, currentWebview: {label:'main'}},
        transformCallback: () => 1,
        invoke: async (cmd, args) => {
          if (cmd === 'load_settings') return {locale:'zh', recentRoots:[], openTabs:[]};
          if (cmd === 'pick_markdown_file') return note;
          if (cmd === 'expose_image') return args.path;
          if (cmd === 'list_dir' || cmd === 'recover_drafts' || cmd === 'take_pending_open_files') return [];
          if (cmd === 'load_ai_config') return {providers:[], activeProviderId:null};
        },
        convertFileSrc: path => new URL('/__pdf_sample__' + path.slice(note.root.length).replaceAll('\\\\', '/'), location).href,
      };
      window.__TAURI_EVENT_PLUGIN_INTERNALS__ = {unregisterListener() {}};
      window.print = () => { window.printCalls = (window.printCalls || 0) + 1; };
    """.replace("NOTE", json.dumps(note)))
    page.goto(url)
    file_menu = page.get_by_role("button", name="文件(F)", exact=True)
    file_menu.click()
    page.get_by_role("button", name="打开文件 Ctrl+O", exact=True).click()
    page.get_by_text(sample.stem, exact=True).first.wait_for()
    file_menu.click()
    page.get_by_role("button", name="导出 PDF（打印）…").click()
    page.wait_for_function("window.printCalls || document.querySelector('.dialog-actions')", timeout=60000)
    missing = page.get_by_role("button", name="忽略缺图并打印")
    if missing.is_visible():
        sources = page.locator(".dialog p").inner_text()
        assert "vialo-mark.svg" not in sources, sources
        print("Remote images unavailable:", sources)
        missing.click()
    page.wait_for_function("window.printCalls === 1")
    assert page.locator(".vialo-pdf img[alt=Vialo]").evaluate("img => img.naturalWidth > 0")
    assert page.locator(".vialo-pdf .katex-display").count() >= 2
    page.pdf(path=output, prefer_css_page_size=True, print_background=True, display_header_footer=True)
    page.keyboard.press("Control+Shift+P")
    page.locator(".palette input").fill("PDF")
    assert page.locator(".palette-list button").all_text_contents() == ["导出 PDF（打印）…"]
    browser.close()

with pymupdf.open(output) as pdf:
    texts = [page.get_text() for page in pdf]
    joined = "\n".join(texts)
    assert "vialo-image-" not in joined and "localhost" not in joined
    assert "格式展示" in joined and "跨页校验结束" in joined
    assert "导出 PDF（打印）…" not in joined  # no app menu in output
    table_pages = [i + 1 for i, text in enumerate(texts) if re.search(r"V-\d{3}", text)]
    assert len(table_pages) >= 2
    for i in table_pages:
        assert "校验编号" in texts[i - 1], f"No repeating header on p{i}"
    for row_id, label in re.findall(r"^\| (V-\d{3}) \| ([^|]+?) \|", note["text"], flags=re.MULTILINE):
        assert joined.count(row_id) == 1, row_id
        page_text = next(text for text in texts if row_id in text)
        assert label in page_text, f"Row split: {row_id}"
    assert len(re.findall(r"V-\d{3}", joined)) == 40
    fonts = {font[3] for page in pdf for font in page.get_fonts()}
    assert any("KaTeX" in font for font in fonts) and "∑" in joined and "∫" in joined, fonts
    # The book inside the flask should remain a vector path.
    assert any(d["rect"].width > 40 and d.get("fill") and
               all(abs(a - b / 255) < .01 for a, b in zip(d["fill"], (240, 161, 55)))
               for page in pdf for d in page.get_drawings()), "Missing vector logo"
    print(f"{Path(output).resolve()}: {len(pdf)} pages; 40 rows on pages {table_pages}; "
          "repeated headers, searchable Chinese, vector logo and KaTeX fonts verified.")
