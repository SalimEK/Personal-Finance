"""Optional browser regression: serve app locally, then run with Python Playwright.
Uses a fresh browser and fictional demo, never existing user data.
Set FINANCE_TEST_URL and CHROMIUM_PATH if needed.
"""
import os
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,headless=True,args=['--no-sandbox','--disable-gpu','--disable-dev-shm-usage'])
 page=b.new_page(viewport={'width':430,'height':932},device_scale_factor=1,is_mobile=True,has_touch=True)
 page.on('dialog',lambda d:d.accept())
 page.goto(os.environ.get('FINANCE_TEST_URL','http://127.0.0.1:4173/'))
 page.get_by_role('button',name='Settings',exact=True).click()
 page.locator('details[data-detail=\"settings:demo\"] > summary').click();page.get_by_role('button',name='Explore demo',exact=True).click()
 page.evaluate('document.fonts.ready')
 routes=['home','activity','search','income','budget','more','accounts','settings','legal','bills','trends','summary','lookback','forecast','health','categories','dashboard','reports','lists','reimbursements','payees','favourites','tags','entry']
 def route(name,extra={}):
  page.evaluate('r=>{history.pushState(r,"","#"+r.name);window.dispatchEvent(new PopStateEvent("popstate",{state:r}));window.scrollTo(0,0)}',dict(name=name,**extra))
 def inspect(name,fit=False,verify=False):
  a=page.evaluate('''()=>({top:getComputedStyle(document.querySelector("#app")).paddingTop,first:Math.round(document.querySelector("#app").firstElementChild.getBoundingClientRect().top),width:document.documentElement.scrollWidth,h:document.documentElement.scrollHeight,list:Math.round(document.querySelector(".pf-verification-rows")?.getBoundingClientRect().height||0),error:!!document.querySelector("#error-home"), headingTop:(()=>{const e=[...document.querySelectorAll('#app h1,#app header,#app .pf-transaction-header')].find(x=>x.getBoundingClientRect().height>0);return e?Math.round(e.getBoundingClientRect().top):null})(), blurred:(()=>{let e=[...document.querySelectorAll('#app h1,#app header,#app .pf-transaction-header')].find(x=>x.getBoundingClientRect().height>0);while(e){if(getComputedStyle(e).filter.includes('blur('))return true;e=e.parentElement}return false})()})''')
  print(name,top,a,flush=True)
  assert a['top']==('85px' if top else '31px') and a['width']<=430 and not a['error'],(name,a)
  assert a['first']>=max(5,top)+25 and (a['headingTop'] is None or a['headingTop']>=max(5,top)+25) and not a['blurred'],(name,a)
  if fit: assert a['h']<=height,(name,a)
  if verify: assert a['list']>=192,(name,a)
 for height,top,bottom in [(932,59,34),(873,0,0),(873,0,34)]:
  page.set_viewport_size({'width':430,'height':height})
  page.evaluate('([t,b])=>{document.documentElement.style.setProperty("--finance-form-top",t+"px");document.documentElement.style.setProperty("--finance-form-bottom",b+"px")}',[top,bottom])
  for r in routes:
   route(r);inspect(r)
  for kind in ['income','refund','transfer']:
   route('entry',{'options':{'type':kind,'accountId':'bank'}});inspect('entry-'+kind)
  for selector,name in [('[data-edit-account]','edit-account'),('[data-account-adjustment]','adjust-account')]:
   route('accounts',{'accountId':'bank'});page.locator(selector).click();inspect(name)
  route('accounts',{'accountId':'bank'})
  inspect('ledger')
  page.locator('[data-account-verify]').click();inspect('verify',True,True)
  date=page.locator('.pf-reconcile-current time')
  assert date.inner_text()=='28 Dec 2026'
  assert date.evaluate('''e=>{const r=e.getBoundingClientRect(),range=document.createRange();range.selectNodeContents(e);const text=range.getBoundingClientRect();const title=document.createRange();title.selectNode(e.parentNode.firstChild);return getComputedStyle(e).display==='block' && title.getBoundingClientRect().bottom<=text.top+1 && range.getClientRects().length===1 && text.left>=r.left-1 && text.right<=r.right+1}''')
  page.locator('[name=statementBalance]').fill('1650')
  inspect('verify-discrepancy',True,True)
  assert 'Discrepancy:' in page.locator('[data-verification-preview]').inner_text()

  assert page.locator('.pf-verification-row input').count()==0
  page.locator('.pf-verification-row').first.click()
  assert page.locator('[data-delete]').count()==1
  page.locator('[data-entry-back]').click()
  assert page.locator('[name=statementBalance]').input_value()=='1650'
  page.locator('[data-review-add]').click()
  assert page.locator('[name=accountId]').input_value()=='bank'
  page.locator('[data-entry-back]').click()
  assert page.locator('[name=statementBalance]').input_value()=='1650'
  page.locator('.pf-verification-rows').evaluate('(e)=>e.scrollTop=e.scrollHeight')
  assert page.locator('.pf-verification-rows').evaluate('(e)=>e.scrollTop')>0
  page.locator('[data-entry-back]').click()
  inspect('ledger-return')
 # End-to-end personal review: add $50 to resolve the discrepancy, edit,
 # delete, and check the updated comparison on each return.
 route('accounts',{'accountId':'bank'})
 page.locator('[data-account-verify]').click()
 from decimal import Decimal
 recorded=Decimal(page.locator('.pf-reconcile-current strong').inner_text().replace('$','').replace(',',''))
 target=str(recorded+50)
 page.locator('[name=statementBalance]').fill(target)
 page.locator('[data-review-add]').click()
 page.locator('[data-kind="income"]').click()
 page.locator('select[name=incomeCategoryId]').select_option('demo-salary')
 page.locator("[data-payee-picker]").click()
 page.locator("[data-payee-value]").first.click()
 page.locator('[data-calc-key="5"]').click()
 page.locator('[data-calc-key="0"]').click()
 page.locator('.pf-calc-save').click()
 page.locator('.pf-account-verification').wait_for()
 assert page.locator('[name=statementBalance]').input_value()==target
 assert page.locator('[data-verify-submit]').is_enabled()
 page.locator('.pf-verification-row').first.click()
 page.locator('[data-calc-key="C"]').click()
 page.locator('[data-calc-key="2"]').click()
 page.locator('[data-calc-key="5"]').click()
 page.locator('.pf-calc-save').click()
 page.locator('.pf-account-verification').wait_for()
 assert '$25.00 higher' in page.locator('[data-verification-preview]').inner_text()
 page.locator('.pf-verification-row').first.click()
 page.locator('[data-delete]').click()
 page.locator('.pf-account-verification').wait_for()
 assert '$50.00 higher' in page.locator('[data-verification-preview]').inner_text()
 page.locator('[name=statementBalance]').fill(str(recorded))
 page.locator('[data-verify-submit]').click()
 page.locator('.pf-account-ledger').wait_for()
 assert 'Verified' in page.locator('.pf-card-verification').inner_text()
 print('add, edit, delete, verify: passed',flush=True)
 b.close()
