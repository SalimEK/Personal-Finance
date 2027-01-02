"""Exercise every current Insights destination and each relocated page through its canonical parent."""
import os
from playwright.sync_api import sync_playwright, expect
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or None,headless=True,args=['--no-sandbox','--disable-gpu','--disable-dev-shm-usage'])
 pg=b.new_page(viewport={'width':430,'height':932},device_scale_factor=2,is_mobile=True,has_touch=True)
 errors=[]
 pg.on('pageerror',lambda err:errors.append(str(err)))
 pg.goto(os.getenv('FINANCE_TEST_URL','http://127.0.0.1:4173/'))
 pg.get_by_role('button',name='Settings',exact=True).click()
 pg.locator('details[data-detail="settings:demo"] > summary').click();pg.get_by_role('button',name='Explore demo',exact=True).click()
 pg.evaluate('document.fonts.ready');pg.evaluate('document.documentElement.style.setProperty("--finance-form-top","59px");document.documentElement.style.setProperty("--finance-form-bottom","34px")')
 before=pg.evaluate('JSON.stringify(Object.entries(localStorage).sort())')
 nav=lambda key:pg.locator(f'#nav [data-route="{key}"]').click()
 def active(key=None):
  selected=pg.locator('#nav [aria-current="page"]')
  if key is None:expect(selected).to_have_count(0)
  else:expect(selected).to_have_attribute('data-route',key)
 nav('more')
 rows=pg.locator('.more-row').evaluate_all('(els)=>els.map(e=>[e.dataset.route,e.querySelector("strong").textContent])')
 assert [route for route,_ in rows]==['summary','dashboard','health','trends','lookback','reports','forecast'],rows
 for route,name in rows:
  pg.locator(f'.more-row[data-route="{route}"]').click()
  assert pg.evaluate('document.body.dataset.page')==route
  active('more')
  back=pg.locator('#app header').first.get_by_role('button',name='‹ Insights',exact=True)
  assert back.is_visible(),(route,name)
  assert back.bounding_box()['x']<45
  assert pg.locator('#app header').first.bounding_box()['y']>=85
  if route=='dashboard':pg.locator('[data-dashboard-period]').select_option('month')
  if route=='trends':pg.locator('[data-trend-count="3"]').click()
  if route=='reports':pg.locator('[data-report-period]').select_option('month')
  back.click()
  assert pg.evaluate('document.body.dataset.page')=='more',route
  print(name,'-> Insights passed',flush=True)
 # Settings classifications are unique and keep contextual returns.
 nav('home');pg.get_by_role('button',name='Settings',exact=True).click();pg.locator('[data-settings-route="payees"]').click();pg.locator('[data-payee-key]').first.click();active()
 pg.locator('[data-payees-back]').click();assert pg.locator('header h1').inner_text()=='Payee Manager'
 pg.locator('[data-payees-back]').click();assert pg.locator('#app h1').inner_text()=='Settings'
 pg.locator('[data-settings-route="tags"]').click();pg.locator('[data-tag-key]').first.click();active()
 pg.locator('[data-tags-back]').click();assert pg.locator('header h1').inner_text()=='Tags'
 pg.locator('[data-tags-back]').click();assert pg.locator('#app h1').inner_text()=='Settings'
 # Activity keeps its calendar and has both records destinations.
 nav('activity');pg.locator('[data-activity-income]').click();active('activity')
 pg.locator('[data-income-category]').first.click();pg.locator('[data-income-back]').click()
 assert pg.locator('[data-income-back]').inner_text()=='‹ Activity';pg.locator('[data-income-back]').click();assert pg.locator('#app h1').inner_text()=='Activity'
 pg.locator('[data-activity-reimbursements]').click();active('activity');pg.locator('[data-reimburse-back]').click();assert pg.locator('#app h1').inner_text()=='Activity'
 # Budget owns the recurring bill list; Home may still open it via shortcut.
 nav('budget');pg.locator('[data-action="bills"]').click();active('budget')
 assert pg.locator('#app h1').inner_text()=='Recurring bills';pg.locator('[data-bills-back]').click()
 assert pg.locator('#app h1').inner_text()=='Budget'
 # Favourites is an Add transaction action (even when empty); return to the same sheet.
 nav('entry');pg.locator('[data-quick-favourites]').click();active();assert pg.locator('#app h1').inner_text()=='Favourites'
 pg.locator('[data-favourites-back]').click();assert pg.locator('.quick-add-dialog[open]').is_visible();assert pg.locator('#app h1').inner_text()=='Budget'
 pg.locator('[data-quick-close]').click()
 nav('home');pg.locator('#app [data-route="income"]').first.click();active('home')
 assert pg.locator('[data-income-back]').inner_text()=='‹ Home';pg.locator('[data-income-back]').click();assert pg.locator('.home-header').is_visible()
 assert pg.evaluate('JSON.stringify(Object.entries(localStorage).sort())')==before
 assert not errors,errors
 print('7 reporting pages; Activity income and reimbursements; Budget bills; Settings tags; Add favourites; Home shortcut; no data changes: passed')
 b.close()
