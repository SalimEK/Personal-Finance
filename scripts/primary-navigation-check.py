"""Home layout is frozen; scrolling-page bars copy its measured geometry."""
import os
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or None,headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
 for w,h,top,bottom in [(430,932,59,34),(430,932,59,12),(430,873,0,0),(375,812,47,34),(320,568,20,0)]:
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
   assert pg.evaluate("getComputedStyle(document.body,'::after').content")=='none'
   if r=='home':
    home=g
    reference=pg.evaluate('getComputedStyle(document.documentElement).getPropertyValue("--finance-home-nav-gap")')
    assert int(reference.removesuffix('px'))==max(6,min(48,round(h-g['bar'][1]-g['bar'][3]))),(g,reference)
    if (w,h,bottom)==(430,932,12):pg.screenshot(path='/tmp/finance97-home.jpg',type='jpeg',quality=94)
  for r in ['activity','budget','more','settings','summary','forecast','reports','categories','lists']:
   route(pg,r);g=geo(pg)
   assert g['position']=='fixed';assert pg.locator('#error-home').count()==0
   # All width/height/inside dimensions match Home; use its actual bottom gap.
   assert g['bar'][0]==home['bar'][0] and g['bar'][2:]==home['bar'][2:],(r,g,home)
   assert abs(h-g['bar'][1]-g['bar'][3]-int(reference.removesuffix('px')))<=1
   for key in ['plus','buttons']:
    ours=g[key] if key=='buttons' else [g[key]]
    theirs=home[key] if key=='buttons' else [home[key]]
    for x,y in zip(ours,theirs):
     assert x[0]==y[0] and x[2:]==y[2:] and abs((x[1]-g['bar'][1])-(y[1]-home['bar'][1]))<=1,(r,x,y)
   mask=pg.evaluate("""()=>{const s=getComputedStyle(document.body,'::after');return {content:s.content,position:s.position,z:s.zIndex,background:s.backgroundImage,height:parseFloat(s.height)}}""")
   assert mask['content']=='""' and mask['position']=='fixed' and mask['height']>=g['bar'][3]+int(reference.removesuffix('px')) and '243, 236, 225' in mask['background'],(r,mask)
   assert pg.evaluate('document.elementFromPoint(innerWidth/2,innerHeight-2)===document.body'),(r,'bottom text/tap target not covered')
   if r=='more':
    assert pg.locator('#app header h1').inner_text()=='Insights'
    assert pg.locator('#app header button').count()==0
   if (w,h,bottom)==(430,932,12) and r in ('activity','budget','more'):
    pg.screenshot(path=f'/tmp/finance97-{r}.jpg',type='jpeg',quality=94)
   pg.evaluate('window.scrollTo(0,document.documentElement.scrollHeight)')
   assert geo(pg)==g and pg.evaluate('document.documentElement.scrollWidth')<=w
  print(f'{w}x{h}, insets {top}/{bottom}: Home unchanged, fixed bar gap {reference}, all rows match, no content visible below',flush=True)
  if original:original.close()
  pg.close()
 b.close()
