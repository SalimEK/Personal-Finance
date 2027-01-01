"""Regression for balanced use of available height in account and transaction edits."""
import os
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or None,headless=True,args=['--no-sandbox'])
 pg=b.new_page(viewport={'width':430,'height':932},device_scale_factor=2,is_mobile=True,has_touch=True)
 pg.on('dialog',lambda d:d.accept())
 pg.goto(os.getenv('FINANCE_TEST_URL','http://127.0.0.1:4173/'))
 pg.get_by_role('button',name='Settings',exact=True).click();pg.locator('details[data-detail=\"settings:demo\"] > summary').click();pg.get_by_role('button',name='Explore demo',exact=True).click()
 pg.locator('.account-coin[data-account="bank"]').click()
 def vp(h,t,bot):
  pg.set_viewport_size({'width':430,'height':h})
  pg.evaluate('([t,b])=>{document.documentElement.style.setProperty("--finance-form-top",t+"px");document.documentElement.style.setProperty("--finance-form-bottom",b+"px")}',[t,bot])
 def measure(name):
  pg.evaluate('document.fonts.ready')
  a=pg.evaluate('''()=>{const r=e=>e?.getBoundingClientRect();const key=r(document.querySelector('.pf-calculator')),act=r(document.querySelector('.pf-entry-actions')),opt=r(document.querySelector('.pf-entry-option-actions')),c=r(document.querySelector('.pf-account-editor .pf-form-card')),save=r(document.querySelector('.pf-account-editor .pf-primary'));return {doc:document.documentElement.scrollHeight,vh:innerHeight,scrollY,actionsGap:key&&act?act.top-key.bottom:null,cardGap:c&&save?save.top-c.bottom:null,elements:[...document.querySelectorAll('.pf-entry-form > *')].filter(e=>r(e).height>0).map(e=>[e.className,Math.round(r(e).top),Math.round(r(e).height),Math.round(r(e).bottom)])}}''')
  print(name,a,flush=True)
  if os.getenv('FINANCE_TEST_SCREENSHOTS'):pg.screenshot(path=os.path.join(os.environ['FINANCE_TEST_SCREENSHOTS'],name+'.png'),full_page=True)
  assert a['doc']<=a['vh'] and a['scrollY']==0,a
  if a['cardGap'] is not None:assert 6<=a['cardGap']<=18,a
  if a['actionsGap'] is not None:assert 8<=a['actionsGap']<=50,a
  return a
 vp(932,59,34);pg.locator('[data-edit-account]').click()
 measure('account');vp(873,0,34);measure('account-short');vp(932,59,34)
 pg.locator('[data-entry-back]').click()
 pg.locator('[data-tx]').first.click();measure('expense');vp(873,0,34);measure('expense-short');vp(932,59,34)
 pg.locator('[data-entry-back]').click()
 pg.locator('[data-account-adjustment]').click()
 pg.locator('[name=actualBalance]').fill('3950.16')
 pg.locator('[name=adjustNote]').fill('Balance reconciliation')
 pg.get_by_role('button',name='Save balance adjustment').click()
 pg.locator('[data-tx]').first.click()
 assert pg.get_by_role('heading',name='Edit adjustment').count()
 measure('adjustment');vp(873,0,34);measure('adjustment-short')
 b.close()
