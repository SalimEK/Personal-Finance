"""Browser regression for the selected amount typography and category budget ring."""
import os
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or None,headless=True,args=['--no-sandbox','--disable-gpu','--disable-dev-shm-usage'])
 pg=b.new_page(viewport={'width':430,'height':932},device_scale_factor=2.197674,is_mobile=True,has_touch=True)
 errors=[]
 pg.on('pageerror',lambda e:errors.append(str(e)))
 pg.on('dialog',lambda d:d.accept())
 pg.goto(os.getenv('FINANCE_TEST_URL','http://127.0.0.1:4173/'))
 pg.get_by_role('button',name='Settings',exact=True).click()
 pg.locator('details[data-detail=\"settings:demo\"] > summary').click();pg.get_by_role('button',name='Explore demo',exact=True).click()
 pg.locator('.account-coin[data-account="bank"]').click()
 pg.locator('[data-account-expense]').click()
 pg.evaluate('document.documentElement.style.setProperty("--finance-form-top","59px");document.documentElement.style.setProperty("--finance-form-bottom","34px")')
 pg.locator('[name=categoryId]').select_option('dining-out')
 pg.evaluate('document.fonts.ready')
 preview=pg.locator('[data-amount-preview]')
 budget=pg.locator('.pf-amount-budget')
 text=budget.inner_text()
 assert '$' in text and '%' in text
 field=pg.locator('[name=amount]')
 field.fill('123.45');field.blur()
 assert preview.inner_text()=='123.45'
 assert preview.locator('.pf-amount-cents').inner_text()=='45'
 assert budget.inner_text()==text, 'Draft must not change already-spent budget'
 def metrics():
  return pg.evaluate('''()=>{const d=document.querySelector('[data-amount-display]'),p=document.querySelector('[data-amount-preview]'),c=d.querySelector('.pf-amount-currency'),e=p.parentElement,dec=p.querySelector('.pf-amount-cents');return {main:parseFloat(getComputedStyle(p).fontSize),currency:parseFloat(getComputedStyle(c).fontSize),cents:dec?parseFloat(getComputedStyle(dec).fontSize):null,available:e.clientWidth,width:p.scrollWidth,screen:innerWidth,document:document.documentElement.scrollWidth}}''')
 m=metrics();print('USD 123.45',m,flush=True)
 assert m['main']==m['currency']==50 and m['cents']==36 and m['width']<=m['available'] and m['document']<=m['screen']
 pg.screenshot(path='/tmp/finance73-amount.png')
 for w in (320,375,430):
  pg.set_viewport_size({'width':w,'height':932})
  field.fill('123456789012.45');field.blur()
  m=metrics();print('long USD',w,m,flush=True)
  assert m['width']<=m['available']+2 and m['document']<=m['screen']
 pg.set_viewport_size({'width':430,'height':932})
 field.fill('12.50');field.blur()
 pg.locator('[data-calc-key="+"]').click();pg.locator('[data-calc-key="2"]').click();assert preview.inner_text()=='12.50+2'
 pg.locator('[data-calc-key="="]').click();assert field.input_value()=='14.50' and preview.inner_text()=='14.50'
 pg.locator('[data-calc-key="C"]').click()
 pg.locator('[data-calc-currency]').click()
 pg.locator('[name=currency]').select_option('LBP')
 if pg.locator('[data-entry-popup="currency"]').evaluate('(e)=>e.open'):
  pg.locator('footer [data-popup-done="currency"]').click()
 field.fill('11070000');field.blur()
 assert pg.locator('.pf-amount-currency').inner_text()=='LBP'
 m=metrics();print('LBP large',m,flush=True)
 assert m['width']<=m['available']+2 and m['document']<=m['screen']
 pg.locator('[data-calc-key="C"]').click()
 pg.locator('[data-kind="income"]').click()
 assert budget.count()==0 and preview.count()==1
 pg.locator('[data-kind="refund"]').click()
 assert budget.count()==0 and preview.count()==1
 assert not errors,errors
 print('Amount display, exact calculator values and category budget ring passed',flush=True)
 b.close()
