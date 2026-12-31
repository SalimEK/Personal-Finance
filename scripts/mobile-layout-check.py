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
 page.get_by_role('button',name='Explore demo',exact=True).click()
 page.evaluate('document.fonts.ready')
 routes=['home','activity','search','income','budget','more','accounts','settings','legal','bills','trends','summary','lookback','forecast','health','categories','dashboard','reports','lists','reimbursements','payees','favourites','tags','entry']
 def route(name,extra={}):
  page.evaluate('r=>{history.pushState(r,"","#"+r.name);window.dispatchEvent(new PopStateEvent("popstate",{state:r}));window.scrollTo(0,0)}',dict(name=name,**extra))
 def inspect(name,fit=False,verify=False):
  a=page.evaluate('''()=>({top:getComputedStyle(document.querySelector("#app")).paddingTop,first:Math.round(document.querySelector("#app").firstElementChild.getBoundingClientRect().top),width:document.documentElement.scrollWidth,h:document.documentElement.scrollHeight,list:Math.round(document.querySelector(".pf-verification-rows")?.getBoundingClientRect().height||0),error:!!document.querySelector("#error-home")})''')
  print(name,top,a,flush=True)
  assert a['top']==('85px' if top else '31px') and a['width']<=430 and not a['error'],(name,a)
  if fit: assert a['h']<=height,(name,a)
  if verify: assert a['list']>=192,(name,a)
 for height,top,bottom in [(932,59,34),(873,0,0),(873,0,34)]:
  page.set_viewport_size({'width':430,'height':height})
  page.evaluate('([t,b])=>{document.documentElement.style.setProperty("--finance-form-top",t+"px");document.documentElement.style.setProperty("--finance-form-bottom",b+"px")}',[top,bottom])
  for r in routes:
   route(r);inspect(r)
  route('accounts',{'accountId':'bank'})
  inspect('ledger')
  page.locator('[data-account-verify]').click();inspect('verify',True,True)
  date=page.locator('.pf-reconcile-current time')
  assert date.inner_text()=='28 Dec 2026'
  assert date.evaluate('''e=>{const r=e.getBoundingClientRect(),range=document.createRange();range.selectNodeContents(e);const text=range.getBoundingClientRect();const title=document.createRange();title.selectNode(e.parentNode.firstChild);return getComputedStyle(e).display==='block' && title.getBoundingClientRect().bottom<=text.top+1 && range.getClientRects().length===1 && text.left>=r.left-1 && text.right<=r.right+1}''')
  page.locator('[name=statementBalance]').fill('1650')
  inspect('verify-discrepancy',True,True)
  assert 'Discrepancy:' in page.locator('[data-verification-preview]').inner_text()

  page.locator('.pf-verification-row input').first.check()
  assert page.locator('[data-verification-count]').inner_text().startswith('1 of')
  page.locator('.pf-verification-rows').evaluate('(e)=>e.scrollTop=e.scrollHeight')
  assert page.locator('.pf-verification-rows').evaluate('(e)=>e.scrollTop')>0
  page.locator('[data-entry-back]').click()
  inspect('ledger-return')
 b.close()
