"""Mobile browser test for real change received popup, with isolated fictional accounts."""
import os
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,headless=True,args=['--no-sandbox','--disable-gpu','--disable-dev-shm-usage'])
 pg=b.new_page(viewport={'width':430,'height':932},is_mobile=True,has_touch=True)
 pg.on('dialog',lambda d:d.accept())
 pg.goto(os.environ.get('FINANCE_TEST_URL','http://127.0.0.1:4173/'))
 pg.get_by_role('button',name='Settings',exact=True).click()
 pg.locator('details[data-detail=\"settings:demo\"] > summary').click();pg.get_by_role('button',name='Explore demo',exact=True).click()
 pg.evaluate("""async()=>{const C=await import('./core.js');const s=C.createState();s.demo=true;s.settings.demoDate='2026-12-28';s.accounts=[
 {id:'usd',name:'Cash USD',kind:'cash',currency:'USD',opening:10000},
 {id:'eur',name:'Cash EUR',kind:'cash',currency:'EUR',opening:10000},
 {id:'lbp',name:'Cash LBP',kind:'cash',currency:'LBP',opening:8950000},
 {id:'usd2',name:'Second USD',kind:'bank',currency:'USD',opening:0}];
 C.setCurrencyRate(s,'EUR','0.9');C.setDefaultExchangeRate(s,'89500');C.validateState(s);
 const key='personal-finance.v1.demo',r=JSON.parse(localStorage.getItem(key));r.state=s;r.revision++;localStorage.setItem(key,JSON.stringify(r));}""")
 pg.reload()
 def post(source,target,expense,tender,expected,allowed,category):
  pg.locator('.account-coin[data-account="'+source+'"]').click()
  pg.locator('[data-account-expense]').click()
  pg.locator('[name=categoryId]').select_option(category)
  pg.locator('[name=amount]').fill(expense)
  toggle=pg.locator('.pf-highlight-toggle').filter(has=pg.locator('[name=cashChange]'))
  assert 'Change received' in toggle.inner_text()
  toggle.click()
  popup=pg.locator('[data-entry-popup="cash-change"]')
  assert popup.evaluate('(e)=>e.open')
  select=pg.locator('[name=changeAccountId]')
  assert set(select.locator('option').evaluate_all('opts=>opts.map(x=>x.value).filter(Boolean)'))==set(allowed)
  select.select_option(target)
  pg.locator('[name=changeTender]').fill(tender)
  pg.locator('[data-change-calculate]').click()
  assert pg.locator('[name=changeReceived]').input_value()==expected
  for height in [932,873]:
   pg.set_viewport_size({'width':430,'height':height})
   geom=popup.evaluate('e=>{let r=e.getBoundingClientRect(),f=e.querySelector("footer").getBoundingClientRect();return [r.top,r.bottom,r.left,r.right,f.bottom,innerHeight]}')
   assert geom[0]>=0 and geom[1]<=geom[5] and geom[2]>=0 and geom[3]<=430 and geom[4]<=geom[1],geom
  pg.set_viewport_size({'width':430,'height':932})
  popup.get_by_role('button',name='Done',exact=True).click()
  assert 'filled' in toggle.get_attribute('class')
  assert pg.locator('[name=splitPayment]').count()==0
  pg.locator('.pf-calc-save').click()
  pg.locator('.pf-account-ledger').wait_for()
  pg.locator('#nav [data-route="home"]').click()
 post('usd','eur','14','20','5.4',['eur','lbp'],'home')
 post('lbp','usd','1253000','1790000','6',['usd','eur','usd2'],'groceries')
 post('eur','lbp','9','18','895000',['usd','lbp','usd2'],'personal')
 result=pg.evaluate("""async()=>{const C=await import('./core.js');const s=JSON.parse(localStorage.getItem('personal-finance.v1.demo')).state;return {count:s.transactions.length,balances:Object.fromEntries(C.accountBalances(s).map(a=>[a.id,a.balance])),expenses:C.derive(s).expenses,income:C.derive(s).income,valid:C.validateState(s)};}""")
 assert result=={'count':3,'balances':{'usd':8600,'eur':8740,'lbp':8055000,'usd2':0},'expenses':3800,'income':0,'valid':True},result
 print('Three currency-pair changes saved from actual mobile forms, receiving-account options and balances verified.',result)
 b.close()
