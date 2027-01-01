"""Exercise the actual selected Champagne 45 theme using only fictional demo data."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright
EXPECTED='linear-gradient(116deg, rgb(193, 142, 68), rgb(255, 231, 175) 33%, rgb(199, 149, 71) 73%, rgb(242, 210, 154))'
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or None,headless=True,args=['--no-sandbox','--disable-gpu','--disable-dev-shm-usage'])
 pg=b.new_page(viewport={'width':430,'height':932},device_scale_factor=2,is_mobile=True,has_touch=True)
 pg.on('dialog',lambda d:d.accept())
 errors=[];pg.on('pageerror',lambda e:errors.append(str(e)))
 pg.goto(os.getenv('FINANCE_TEST_URL','http://127.0.0.1:4173/'))
 pg.get_by_role('button',name='Settings',exact=True).click()
 pg.locator('details[data-detail=\"settings:demo\"] > summary').click();pg.get_by_role('button',name='Explore demo',exact=True).click()
 pg.evaluate('document.documentElement.style.setProperty("--finance-form-top","59px");document.documentElement.style.setProperty("--finance-form-bottom","34px")')
 pg.evaluate('document.fonts.ready')
 def route(name,**extra):
  pg.evaluate('r=>{history.pushState(r,"","#"+r.name);window.dispatchEvent(new PopStateEvent("popstate",{state:r}));window.scrollTo(0,0)}',dict(name=name,**extra))
 def gradient(sel):
  return pg.locator(sel).first.evaluate('(e)=>getComputedStyle(e).backgroundImage')
 def shot(name,scroll=False):
  if not scroll:pg.evaluate('window.scrollTo(0,0)')
  pg.wait_for_timeout(75)
  dims=pg.evaluate('({width:document.documentElement.scrollWidth,height:document.documentElement.scrollHeight,viewport:innerHeight,background:getComputedStyle(document.documentElement).backgroundColor,error:!!document.querySelector("#error-home")})')
  assert dims['width']<=430 and dims['background']=='rgb(233, 223, 208)' and not dims['error'],(name,dims)
  print(name,dims,flush=True)
  if os.getenv('CHAMPAGNE_TEST_SCREENSHOTS'):
   pg.screenshot(path=str(Path(os.environ['CHAMPAGNE_TEST_SCREENSHOTS'])/(name+'.png')),animations='disabled')
 assert gradient('#nav .add-icon')==EXPECTED
 assert pg.locator('.gear-button #praxis-cog-face stop').first.evaluate('(e)=>getComputedStyle(e).stopColor')=='rgb(255, 245, 215)'
 assert pg.locator('.gear-button svg>path').first.evaluate('(e)=>getComputedStyle(e).fill')=='rgb(140, 98, 43)'
 assert pg.locator('.gear-button').evaluate('(e)=>getComputedStyle(e).backgroundColor')=='rgba(0, 0, 0, 0)'
 assert pg.locator('.gear-button').evaluate('(e)=>getComputedStyle(e).boxShadow')=='none'
 assert pg.locator('.brand-icon').evaluate('(e)=>[e.offsetWidth,e.offsetHeight,e.naturalWidth]')==[52,52,180]
 assert gradient('.week-cell.selected')==EXPECTED
 assert pg.locator('.category-grid.white-block').evaluate('(e)=>getComputedStyle(e).backgroundImage')=='none'
 assert pg.locator('.category-grid.white-block').evaluate('(e)=>parseFloat(getComputedStyle(e).columnGap)')>0
 assert pg.locator('.account-coin[data-currency="LBP"] .coin-native-amount').inner_text()=='13,425,000'
 shot('home')
 assert pg.evaluate('document.documentElement.scrollHeight===innerHeight')
 # Each ledger uses the exact shared homepage hero finish; name and icon
 # follow the selected account foreground for all eight demo accounts.
 hero_bg=gradient('.hero')
 hero_shadow=pg.locator('.hero').evaluate('(e)=>getComputedStyle(e).boxShadow')
 account_colors=pg.locator('.account-coin').evaluate_all('(els)=>els.map(e=>[e.dataset.account,getComputedStyle(e.querySelector(".icon")).color])')
 for account_id,ink in account_colors:
  route('accounts',accountId=account_id)
  assert gradient('.pf-account-detail')==hero_bg
  assert pg.locator('.pf-account-detail').evaluate('(e)=>getComputedStyle(e).boxShadow')==hero_shadow
  assert pg.locator('.pf-account-card-name h1').evaluate('(e)=>getComputedStyle(e).color')==ink
  assert pg.locator('.pf-account-emblem svg').evaluate('(e)=>getComputedStyle(e).color')==ink
  assert pg.locator('.pf-account-detail').evaluate('(e)=>getComputedStyle(e).borderTopColor')=='rgba(0, 0, 0, 0)'
 print('Eight account colors exactly match homepage icons and shared card finish',flush=True)
 route('accounts',accountId='bank');assert gradient('[data-account-transfer]')==EXPECTED;shot('account')
 pg.locator('[data-account-expense]').click()
 assert pg.locator('.pf-calc-save').is_disabled()
 assert pg.locator('.pf-calc-save').evaluate('(e)=>getComputedStyle(e).backgroundColor')=='rgb(226, 217, 202)'
 pg.locator('[name=categoryId]').select_option('groceries')
 for sel in ['[data-tip-row]','[data-reimburse-row]','[data-entry-recurrence]','[data-split-toggle]','[data-save-another]','[data-calc-save],.pf-calc-save']:
  assert pg.locator(sel).first.evaluate('(e)=>getComputedStyle(e).backgroundColor')=='rgb(226, 217, 202)',sel
 shot('transaction-disabled')
 pg.locator('[name=amount]').fill('125.45');pg.locator('[name=amount]').blur()
 pg.get_by_role('button',name='Supermarket',exact=True).click()
 pg.locator('[name=tipAmount]').click();pg.locator('[data-calc-key="5"]').click();pg.locator('.pf-calc-save').click()
 pg.locator('[data-reimburse-full]').click()
 pg.locator('[name=reimbursementExpected]').click();pg.locator('[data-calc-key="2"]').click();pg.locator('[data-calc-key="0"]').click();pg.locator('.pf-calc-save').click()
 for sel in ['.pf-kind-tabs button.selected','.pf-subchips button.selected','[data-tip-row]','[data-reimburse-row]','.pf-calc-save','[data-save-another]']:
  assert gradient(sel)==EXPECTED,(sel,gradient(sel))
 assert gradient('.pf-subchips button:not(.selected)')=='linear-gradient(125deg, rgb(224, 209, 189), rgb(240, 230, 216) 65%, rgb(232, 220, 203))'
 assert pg.locator('.pf-subchips button:not(.selected)').first.evaluate('(e)=>getComputedStyle(e).backgroundColor')=='rgba(0, 0, 0, 0)'
 assert pg.locator('.pf-subchips button:not(.selected)').first.evaluate('(e)=>getComputedStyle(e).boxShadow')!='none'
 assert pg.locator('.pf-subchips button:not(.selected)').first.evaluate('(e)=>getComputedStyle(e).borderTopColor')=='rgb(218, 203, 182)'
 shot('transaction')
 pg.locator('[data-entry-recurrence]').click();shot('recurring-popup');pg.locator('.pf-recurrence-dialog header button').click()
 pg.locator('[data-split-toggle]').click();shot('split-popup');pg.locator('[data-entry-popup="split-category"] header button').click()
 # Leave the unsaved fictional draft; this is an isolated browser.
 for name in ['accounts','settings','more','activity','search','income','budget','bills','dashboard','reports','health','trends','summary','lookback','forecast','categories','lists','reimbursements','payees','favourites','tags','legal']:
  route(name);shot(name)
  if name=='activity':
   assert gradient('.v-day.v-selected')==EXPECTED
   assert pg.locator('.v-month').evaluate('(e)=>getComputedStyle(e).boxShadow').startswith('rgb') or 'inset' in pg.locator('.v-month').evaluate('(e)=>getComputedStyle(e).boxShadow')
   title=pg.locator('.v-card h2').first.inner_text()
   pg.locator('[data-month="-1"]').click();assert pg.locator('.v-card h2').first.inner_text()!=title
   pg.locator('[data-month="1"]').click();assert pg.locator('.v-card h2').first.inner_text()==title
   pg.locator('[data-action="today"]').click();assert gradient('.v-day.v-selected')==EXPECTED
   assert pg.locator('[data-day="2026-12-27"]').get_attribute('data-heat')=='4'
   assert pg.locator('[data-day="2026-12-28"]').get_attribute('data-heat')=='3'
   assert pg.locator('[data-day="2027-01-02"]').get_attribute('data-heat')=='0'
   assert 'rgb(189, 130, 40)' in gradient('[data-day="2026-12-27"]')
   assert 'inset' in pg.locator('.v-month').evaluate('(e)=>getComputedStyle(e).boxShadow')
   assert pg.locator('.v-heat-legend').is_visible()
   assert gradient('[data-day="2026-12-27"]')==gradient('.v-heat-legend i[data-heat="4"]')
   shot('calendar')
   route('home');pg.get_by_role('button',name='Hide financial amounts').click();route('activity')
   assert pg.locator('.v-month [data-heat]').count()==0
   assert pg.locator('.v-heat-legend').count()==0
   assert gradient('.v-day.v-selected')==EXPECTED
   route('home');pg.get_by_role('button',name='Reveal financial amounts').click();route('activity')
   assert pg.locator('.v-month [data-heat="4"]').count()>0
  if name=='dashboard':
   assert pg.locator('.finance-donut').first.evaluate('(e)=>getComputedStyle(e).backgroundImage').startswith('conic-gradient')
   track=pg.locator('.v-track>span').first
   assert track.evaluate('(e)=>getComputedStyle(e).backgroundImage').startswith('linear-gradient')
  if name=='trends':
   assert pg.locator('svg[aria-label^="Period comparison chart"] linearGradient').count()==5
   assert pg.locator('svg[aria-label^="Period comparison chart"] rect[fill^="url("]').count()>0
   pg.locator('svg[aria-label^="Period comparison chart"]').first.scroll_into_view_if_needed()
   shot('trends-chart',True)
  if name=='health':
   assert pg.locator('.v-health-plot polyline').first.evaluate('(e)=>getComputedStyle(e).stroke')=='rgb(67, 170, 180)'
  if name=='dashboard':
   pg.locator('.finance-donut').first.scroll_into_view_if_needed();shot('dashboard-chart',True)
   pg.get_by_role('heading',name='Income and spending',exact=True).scroll_into_view_if_needed();shot('dashboard-bars',True)
 assert not errors,errors
 print('Champagne theme across all routes, exact accent, disabled controls and chart geometry: passed')
 b.close()
