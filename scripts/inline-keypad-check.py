"""Use the real calculator for inline expense amounts; no native keyboard."""
import os
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or None,headless=True,args=['--no-sandbox','--disable-gpu','--disable-dev-shm-usage'])
 pg=b.new_page(viewport={'width':430,'height':932},device_scale_factor=2,is_mobile=True,has_touch=True)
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
 def key(k):pg.locator('[data-calc-key="'+k+'"]').click()
 amount=pg.locator('[name=amount]');tip=pg.locator('[name=tipAmount]');reimb=pg.locator('[name=reimbursementExpected]');save=pg.locator('.pf-calc-save')
 assert tip.is_disabled() and reimb.is_disabled()
 key('5');key('0')
 assert amount.input_value()=='50'
 for f in [tip,reimb]:
  assert f.get_attribute('inputmode')=='none' and f.get_attribute('readonly') is not None
 tip.click();assert save.inner_text()=='Done' and 'pf-keypad-target' in tip.get_attribute('class')
 assert pg.locator('[data-calc-currency]').is_disabled()
 key('5');key('.');key('2');key('5')
 assert tip.input_value()=='5.25' and amount.input_value()=='50'
 assert pg.evaluate('visualViewport.scale')==1 and pg.evaluate('scrollY')==0
 save.click();assert save.inner_text()=='Save' and tip.input_value()=='5.25'
 assert pg.get_by_role('heading',name='New transaction').is_visible()
 # Tap label for the full reimbursement, then edit it using the same keypad.
 pg.locator('[data-reimburse-full]').click();assert reimb.input_value()=='50'
 reimb.click();assert save.inner_text()=='Done' and 'pf-keypad-target' in reimb.get_attribute('class')
 key('2');key('0');key('.');key('5')
 assert reimb.input_value()=='20.5' and amount.input_value()=='50'
 save.click();assert save.inner_text()=='Save'
 tip.click();key('9');key('9')
 assert tip.input_value()=='9' and pg.locator('[data-tip-warning]').is_visible()
 key('C');key('5');save.click()
 assert tip.input_value()=='5'
 # Touch target switches deliberately; actual transaction Save stays separate.
 reimb.click();amount.click();assert save.inner_text()=='Save';key('0');assert amount.input_value()=='500'
 key('C');key('5');key('0')
 assert reimb.input_value()=='20.5' and tip.input_value()=='5'
 save.click()
 assert pg.get_by_role('heading',name='New transaction').count()==0
 assert not errors,errors
 print('Shared keypad: tip, reimbursement, limits, Done, currency, and real Save passed',flush=True)
 b.close()
