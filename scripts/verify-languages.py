"""Language pack regression with a mock native store. Run with the development or preview URL."""
import sys
from playwright.sync_api import sync_playwright,expect
from workspace_fixture import bridge
fixture=bridge.replace("locale:'zh'","locale:localStorage.choice||'zh'").replace("if (cmd === 'load_settings')", """
if(cmd==='language_files')return JSON.parse(localStorage.packs||'{}');
if(cmd==='plugin:app|version')return '1.2.0';
if(cmd==='save_session')localStorage.choice=args.patch.locale;
if(cmd==='language_dialog'){
 if(args.template){window.exported=JSON.parse(args.template); return ''}
 return JSON.stringify({locale:'fr-FR',name:'Français',fallback:'en',translations:{menuFile:'Fichier',settingsGeneral:'Général'}})
}
if(cmd==='manage_language'){
 let p=JSON.parse(localStorage.packs||'{}');
 if(args.action==='write')p[args.id]=args.data;
 if(args.action==='remove')delete p[args.id];
 if(args.action==='read')return window.edited||p[args.id];
 localStorage.packs=JSON.stringify(p)
}
if (cmd === 'load_settings')""")
with sync_playwright() as pw:
 b=pw.chromium.launch()
 p=b.new_page(locale='zh-CN')
 p.set_default_timeout(15000)
 p.add_init_script(fixture)
 p.goto(sys.argv[1])
 def settings(label):
  p.evaluate('window.__startWorkspace()')
  p.locator('.ai-panel-settings').click()
  p.locator('.menu button').first.click()
  p.locator('.settings-nav button').filter(has_text=label).click()
 settings('通用')
 panel=p.locator('.language-settings')
 panel.get_by_text('导出语言模板').click()
 p.wait_for_function("window.exported?.translations.menuFile==='文件'")
 panel.get_by_text('导入语言包').click()
 expect(p.locator('html')).to_have_attribute('lang','fr-FR')
 expect(p.locator('.menubar')).to_contain_text('Fichier')
 p.wait_for_function("localStorage.choice==='custom:fr-fr'")
 p.reload()
 settings('Général')
 expect(panel.locator('select')).to_have_value('custom:fr-fr')
 panel.get_by_text('Import language pack',exact=True).click()
 panel.get_by_text('Cancel',exact=True).click()
 p.evaluate("window.edited='{'")
 panel.get_by_text('Reload',exact=True).click()
 expect(panel.locator('[role=status]')).to_contain_text('JSON')
 expect(p.locator('.menubar')).to_contain_text('Fichier')
 p.evaluate("window.edited=JSON.parse(localStorage.packs)['fr-fr'].replace('Fichier','Dossier')")
 panel.get_by_text('Reload',exact=True).click()
 expect(p.locator('.menubar')).to_contain_text('Dossier')
 panel.get_by_text('Remove',exact=True).click()
 panel.get_by_text('OK',exact=True).click()
 expect(panel.locator('select')).to_have_value('en')
 print('PASS language pack UI')
