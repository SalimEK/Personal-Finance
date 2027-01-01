"""Keep the approved Home and account-list flow; Insights matches Activity/Budget.
Set FINANCE_BASELINE_URL to compare to the original pre-Insights build.
"""
import os
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or None,headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
 for w,h,top,bottom in [(430,932,59,34),(430,873,0,0),(375,812,47,34),(320,568,20,0)]:
  def start(url):
   pg=b.new_page(viewport={'width':w,'height':h},device_scale_factor=2,is_mobile=True,has_touch=True)
   pg.goto(url)
   pg.evaluate('([t,b])=>{document.documentElement.style.setProperty("--finance-form-top",t+"px");document.documentElement.style.setProperty("--finance-form-bottom",b+"px")}',[top,bottom])
   pg.get_by_role('button',name='Settings',exact=True).click();pg.locator('details[data-detail="settings:demo"] > summary').click();pg.get_by_role('button',name='Explore demo',exact=True).click();pg.evaluate('document.fonts.ready')
   return pg
  def route(pg,name):
   pg.evaluate('r=>{history.pushState(r,"","#"+r.name);window.dispatchEvent(new PopStateEvent("popstate",{state:r}));window.scrollTo(0,0)}',dict(name=name))
  def geo(pg):
   return pg.locator('#nav').evaluate('''n=>{const rect=e=>{const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height]};return {bar:rect(n),plus:rect(n.querySelector('.add-icon')),buttons:[...n.querySelectorAll('button')].map(rect),position:getComputedStyle(n).position}}''')
  pg=start(os.getenv('FINANCE_TEST_URL','http://127.0.0.1:4173/'))
  original=start(os.environ['FINANCE_BASELINE_URL']) if os.getenv('FINANCE_BASELINE_URL') else None
  for r in ('home','accounts'):
   route(pg,r);g=geo(pg);assert g['position']=='relative',(r,g)
   if original:
    route(original,r);assert g==geo(original),(r,g,geo(original))
   last=pg.locator('#app .legend' if r=='home' else '#app').bounding_box()
   assert last['y']+last['height']<=g['bar'][1],(w,h,r,last,g)
   if r=='home':
    print(w,h,'Home calendar legend bottom',last['y']+last['height'],'bar top',g['bar'][1],flush=True)
    if (w,h)==(430,932):
     pg.screenshot(path='/tmp/finance96-home-restored.jpg',type='jpeg',quality=94,full_page=True)
  fixed_baseline=None
  for r in ['activity','budget','more','settings','summary','forecast','reports','categories','lists']:
   route(pg,r);g=geo(pg)
   assert g['position']=='fixed';assert pg.locator('#error-home').count()==0
   if original and r in ('activity','budget'):
    route(original,r);assert g==geo(original),(r,g,geo(original))
   if fixed_baseline is None:fixed_baseline=g
   assert g==fixed_baseline,(w,h,r,g,fixed_baseline)
   if r=='more':
    assert pg.locator('#app header h1').inner_text()=='Insights'
    assert pg.locator('#app header button').count()==0
    if (w,h)==(430,932):pg.screenshot(path='/tmp/finance96-insights-restored.jpg',type='jpeg',quality=94)
   pg.evaluate('window.scrollTo(0,document.documentElement.scrollHeight)')
   assert geo(pg)==fixed_baseline
   assert pg.evaluate('document.documentElement.scrollWidth')<=w
  print(f'{w}x{h}, insets {top}/{bottom}: Home and accounts unobstructed, Insights matches Activity and Budget',flush=True)
  if original:original.close()
  pg.close()
 b.close()
