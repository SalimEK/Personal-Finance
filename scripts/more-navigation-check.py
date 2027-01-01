"""Exercise all actual More-menu destinations and contextual drilldown returns."""
import os
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or None,headless=True,args=['--no-sandbox','--disable-gpu','--disable-dev-shm-usage'])
 pg=b.new_page(viewport={'width':430,'height':932},device_scale_factor=2,is_mobile=True,has_touch=True)
 pg.goto(os.getenv('FINANCE_TEST_URL','http://127.0.0.1:4173/'))
 pg.get_by_role('button',name='Settings',exact=True).click()
 pg.locator('details[data-detail=\"settings:demo\"] > summary').click();pg.get_by_role('button',name='Explore demo',exact=True).click()
 pg.evaluate('document.fonts.ready');pg.evaluate('document.documentElement.style.setProperty("--finance-form-top","59px");document.documentElement.style.setProperty("--finance-form-bottom","34px")')
 before=pg.evaluate('JSON.stringify(Object.entries(localStorage).sort())')
 pg.locator('#nav [data-route="more"]').click()
 rows=pg.locator('.more-row').evaluate_all('(els)=>els.map(e=>[e.dataset.route,e.querySelector("strong").textContent])')
 assert len(rows)==12,rows
 for route,name in rows:
  pg.locator(f'.more-row[data-route="{route}"]').click()
  assert pg.evaluate('document.body.dataset.page')==route
  back=pg.locator('#app header').first.get_by_role('button',name='‹ Insights',exact=True)
  assert back.is_visible(),(route,name)
  assert back.bounding_box()['x']<45
  assert pg.locator('#app header').first.bounding_box()['y']>=85
  # Check that any in-place rerender preserves the return button.
  if route=='dashboard':pg.locator('[data-dashboard-period]').select_option('month')
  if route=='trends':pg.locator('[data-trend-count="3"]').click()
  if route=='reports':pg.locator('[data-report-period]').select_option('month')
  back.click()
  assert pg.evaluate('document.body.dataset.page')=='more',route
  print(name,'-> Insights passed',flush=True)
 # Nested category, payee, tag returns remain contextual.
 pg.locator('#nav [data-route="home"]').click();pg.get_by_role('button',name='Settings',exact=True).click();pg.locator('[data-settings-route="payees"]').click();pg.locator('[data-payee-key]').first.click()
 pg.locator('[data-payees-back]').click();assert pg.locator('header h1').inner_text()=='Payee Manager'
 pg.locator('[data-payees-back]').click();assert pg.locator('#app h1').inner_text()=='Settings'
 pg.locator('#nav [data-route="more"]').click();pg.locator('.more-row[data-route="tags"]').click();pg.locator('[data-tag-key]').first.click()
 pg.locator('[data-tags-back]').click();assert pg.locator('header h1').inner_text()=='Tags'
 pg.locator('[data-tags-back]').click()
 pg.locator('.more-row[data-route="income"]').click()
 pg.locator('[data-income-category]').first.click();pg.locator('[data-income-back]').click()
 assert pg.locator('[data-income-back]').inner_text()=='‹ Insights'
 pg.locator('[data-income-back]').click()
 pg.locator('#nav [data-route="home"]').click();pg.locator('#app [data-route="income"]').first.click()
 assert pg.locator('[data-income-back]').inner_text()=='‹ Home';pg.locator('[data-income-back]').click()
 assert pg.locator('.home-header').is_visible()
 assert pg.evaluate('JSON.stringify(Object.entries(localStorage).sort())')==before
 print('12 Insights entries, 3 nested returns, home-origin Income, unchanged records: passed')
 b.close()
