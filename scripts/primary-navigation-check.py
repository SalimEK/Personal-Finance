"""Verify consistent bottom bar, main-tab headings and scroll clearance."""
import os
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or None,headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
 for w,h,top,bottom in [(430,932,59,34),(430,873,0,0),(375,812,47,34),(320,568,20,0)]:
  pg=b.new_page(viewport={'width':w,'height':h},device_scale_factor=2,is_mobile=True,has_touch=True)
  pg.goto(os.getenv('FINANCE_TEST_URL','http://127.0.0.1:4173/'))
  pg.evaluate('([t,b])=>{document.documentElement.style.setProperty("--finance-form-top",t+"px");document.documentElement.style.setProperty("--finance-form-bottom",b+"px")}',[top,bottom])
  pg.get_by_role('button',name='Settings',exact=True).click();pg.locator('details[data-detail="settings:demo"] > summary').click();pg.get_by_role('button',name='Explore demo',exact=True).click();pg.evaluate('document.fonts.ready')
  def route(name,extra={}):
   pg.evaluate('r=>{history.pushState(r,"","#"+r.name);window.dispatchEvent(new PopStateEvent("popstate",{state:r}));window.scrollTo(0,0)}',dict(name=name,**extra))
  def geo():
   return pg.locator('#nav').evaluate('''n=>{const rect=e=>{const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height]};return {bar:rect(n),plus:rect(n.querySelector('.add-icon')),buttons:[...n.querySelectorAll('button')].map(rect),position:getComputedStyle(n).position}}''')
  baseline=geo()
  assert baseline['position']=='fixed'
  assert abs(baseline['bar'][1]+baseline['bar'][3]-(h-max(5,bottom)-1))<1,(w,h,bottom,baseline)
  assert pg.locator('#app .legend').bounding_box()['y']+pg.locator('#app .legend').bounding_box()['height']<=baseline['bar'][1]+1 or pg.evaluate('document.documentElement.scrollHeight')>h
  for r in ['home','activity','budget','more','settings','accounts','summary','forecast','reports','categories','lists']:
   route(r)
   assert geo()==baseline,(w,h,r,geo(),baseline)
   assert pg.locator('#error-home').count()==0
   if r in ['activity','budget','more']:
    assert pg.locator('#app header button.back').count()==0
   if r=='more':
    assert pg.locator('#app header h1').inner_text()=='Insights'
    assert pg.locator('#app header button').count()==0
    assert pg.locator('#app header h1').bounding_box()['x']==pg.locator('#app .more-menu').first.bounding_box()['x']
    if (w,h)==(430,932):
     pg.screenshot(path='/tmp/finance94-more-aligned.jpg',type='jpeg',quality=94)
   pg.evaluate('window.scrollTo(0,document.documentElement.scrollHeight)')
   assert geo()==baseline,(w,h,r,'scrolled',geo(),baseline)
   assert pg.evaluate('document.documentElement.scrollWidth')<=w
   # Content can always scroll above the bar, including the last actual row.
   if r=='more':
    assert pg.locator('.more-row').last.bounding_box()['y']+pg.locator('.more-row').last.bounding_box()['height']<baseline['bar'][1]+1
  print(f'{w}x{h}, insets {top}/{bottom}: same nav and centered plus across all routes and at scroll bottom',flush=True)
  pg.close()
 b.close()
