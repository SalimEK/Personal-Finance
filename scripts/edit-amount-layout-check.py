"""Regression for shared amount design and edit-screen safe-area layout."""
import os
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or None,headless=True,args=['--no-sandbox'])
 pg=b.new_page(viewport={'width':430,'height':932},device_scale_factor=2,is_mobile=True,has_touch=True)
 pg.on('dialog',lambda d:d.accept())
 pg.on('pageerror',lambda e:print('PAGE ERROR',e))
 pg.goto(os.getenv('FINANCE_TEST_URL','http://127.0.0.1:4173/'))
 pg.get_by_role('button',name='Settings',exact=True).click()
 pg.locator('details[data-detail=\"settings:demo\"] > summary').click();pg.get_by_role('button',name='Explore demo',exact=True).click()
 pg.locator('.account-coin[data-account="bank"]').click()
 pg.evaluate('document.documentElement.style.setProperty("--finance-form-top","59px");document.documentElement.style.setProperty("--finance-form-bottom","34px")')
 def measure(name):
  pg.evaluate('document.fonts.ready')
  a=pg.evaluate('''()=>({doc:document.documentElement.scrollHeight,vh:innerHeight,scrollY,head:document.querySelector('h1').getBoundingClientRect().top,amount:[...document.querySelectorAll('.pf-calc-display,.pf-reconcile-current strong')].map(e=>[getComputedStyle(e).fontFamily,e.innerText]),actions:[...document.querySelectorAll('.pf-entry-actions button')].map(e=>[e.innerText,Math.round(e.getBoundingClientRect().bottom)]),elements:[...document.querySelectorAll('.pf-entry-form > *')].filter(e=>e.getBoundingClientRect().height>0).map(e=>[e.className,Math.round(e.getBoundingClientRect().height),Math.round(e.getBoundingClientRect().bottom)])})''')
  print(name,a,flush=True)
  assert a['head']>=0 and a['doc']<=a['vh'] and a['scrollY']==0,a
  assert all('DM Sans' in x[0] for x in a['amount']),a
  assert pg.evaluate('getComputedStyle(document.documentElement).backgroundColor')=='rgb(233, 223, 208)'
  if os.getenv('FINANCE_TEST_SCREENSHOTS'):pg.screenshot(path=os.path.join(os.environ['FINANCE_TEST_SCREENSHOTS'],name+'.png'),full_page=True)
  return a
 pg.locator('[data-account-transfer]').click();measure('transfer')
 pg.locator('[name=amount]').fill('123.45');pg.locator('[name=amount]').blur()
 assert pg.locator('[data-amount-preview]').inner_text()=='123.45'
 assert pg.locator('.pf-amount-cents').inner_text()=='45'
 pg.locator('[data-calc-key="C"]').click()
 pg.locator('[data-entry-back]').click()
 pg.locator('[data-account-adjustment]').click();measure('adjust')
 assert pg.locator('.pf-reconcile-current .pf-amount-cents').inner_text()
 pg.locator('[data-entry-back]').click()
 pg.locator('[data-account-verify]').click();measure('verify')
 assert pg.locator('.pf-reconcile-current .pf-amount-cents').inner_text()
 pg.locator('[data-entry-back]').click()
 pg.locator('[data-tx]').first.click();a=measure('edit')
 assert a['doc']<=a['vh'],a
 for h,t,bot in [(873,0,34),(873,0,0),(932,59,34)]:
  pg.set_viewport_size({'width':430,'height':h})
  pg.evaluate('([t,b])=>{document.documentElement.style.setProperty("--finance-form-top",t+"px");document.documentElement.style.setProperty("--finance-form-bottom",b+"px")}',[t,bot])
  a=measure('edit-'+str(h)+'-'+str(bot));assert a['doc']<=a['vh'],a
 b.close()
