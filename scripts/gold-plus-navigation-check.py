"""Check the approved Gold Plus Only navigation using fictional demo data."""
import os
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or None,args=['--no-sandbox','--disable-gpu','--disable-dev-shm-usage'])
 for width,height in [(430,932),(375,812)]:
  pg=b.new_page(viewport={'width':width,'height':height},device_scale_factor=2,is_mobile=True,has_touch=True)
  pg.goto(os.getenv('FINANCE_TEST_URL','http://127.0.0.1:4173/'))
  pg.get_by_role('button',name='Settings',exact=True).click();pg.locator('details[data-detail=\"settings:demo\"] > summary').click();pg.get_by_role('button',name='Explore demo',exact=True).click()
  pg.evaluate('document.fonts.ready')
  pg.evaluate('document.documentElement.style.setProperty("--finance-form-top","59px");document.documentElement.style.setProperty("--finance-form-bottom","34px")')
  for route in ['home','accounts','activity','budget','more']:
   pg.evaluate('r=>{history.pushState({name:r},"","#"+r);window.dispatchEvent(new PopStateEvent("popstate",{state:{name:r}}));window.scrollTo(0,0)}',route)
   stat=pg.locator('#nav').evaluate('''nav=>{const b=nav.querySelector('[data-route="entry"]'),c=b.querySelector('.add-icon'),svg=c.querySelector('svg'),p=svg.querySelector('path');const rect=e=>{const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,w:r.width,h:r.height}};return {nav:rect(nav),button:rect(b),circle:rect(c),plus:rect(p),labels:[...nav.querySelectorAll('button:not([data-route="entry"])>span:last-child')].map(e=>e.getBoundingClientRect().top),viewport:document.documentElement.scrollWidth}}''')
   for a,bb in [('nav','circle'),('circle','plus'),('button','circle')]:
    for coord in ['x','y']:
     assert abs(stat[a][coord]-stat[bb][coord])<1.1,(width,route,a,bb,coord,stat)
   assert stat['button']['w']>=44 and stat['button']['h']>=44,(route,stat)
   assert max(stat['labels'])-min(stat['labels'])<1.1,(route,stat)
   assert stat['viewport']<=width
   assert pg.locator('#nav [data-route="entry"] > span:last-child').evaluate('(e)=>getComputedStyle(e).clipPath')=='inset(50%)'
   pg.locator('#nav').get_by_role('button',name='Add transaction',exact=True).click()
   assert pg.locator('.quick-add-dialog[open]').is_visible()
   pg.locator('.quick-add-dialog [data-quick-close]').click()
   assert not pg.locator('.quick-add-dialog[open]').count()
   print(width,route,'circle, plus, accessible name and full tap target verified',flush=True)
  pg.close()
 b.close()
