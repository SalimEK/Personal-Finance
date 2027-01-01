"""Optional transaction UI regression using a fresh fictional demo. Serve locally first; set FINANCE_TEST_URL and CHROMIUM_PATH as needed."""
import os
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,headless=True,args=['--no-sandbox','--disable-gpu','--disable-dev-shm-usage'])
 pg=b.new_page(viewport={'width':430,'height':932},device_scale_factor=2,is_mobile=True,has_touch=True)
 pg.on('pageerror',lambda e:print("JS ERROR",e,flush=True))
 pg.on('dialog',lambda d:d.accept())
 pg.goto(os.environ.get('FINANCE_TEST_URL','http://127.0.0.1:4173/'))
 pg.get_by_role('button',name='Settings',exact=True).click()
 pg.locator('details[data-detail=\"settings:demo\"] > summary').click();pg.get_by_role('button',name='Explore demo',exact=True).click()
 pg.locator('.account-coin[data-account="bank"]').click()
 transfer_fill=pg.locator('[data-account-transfer]').evaluate('(e)=>getComputedStyle(e).backgroundImage')
 assert transfer_fill=='linear-gradient(116deg, rgb(193, 142, 68), rgb(255, 231, 175) 33%, rgb(199, 149, 71) 73%, rgb(242, 210, 154))'
 pg.locator('#nav [data-route="entry"]').click()
 assert pg.locator('.quick-add-transfer').evaluate('(e)=>getComputedStyle(e).backgroundImage')==transfer_fill
 pg.locator('[data-quick-close]').click()
 pg.locator('[data-account-expense]').click()
 pg.evaluate('document.fonts.ready')
 def viewport(h,t,bot):
  pg.set_viewport_size({'width':430,'height':h})
  pg.evaluate('([t,b])=>{document.documentElement.style.setProperty("--finance-form-top",t+"px");document.documentElement.style.setProperty("--finance-form-bottom",b+"px")}',[t,bot])
 def popup_fits(d):
  box=d.evaluate("e=>{const r=e.getBoundingClientRect(),f=e.querySelector('footer').getBoundingClientRect();return {top:r.top,bottom:r.bottom,left:r.left,right:r.right,footerBottom:f.bottom,vh:innerHeight,vw:innerWidth}}")
  assert box['top']>=0 and box['bottom']<=box['vh'] and box['left']>=0 and box['right']<=box['vw'] and box['footerBottom']<=box['bottom'],box
 def report(name):
  pg.wait_for_timeout(80)
  a=pg.evaluate('''()=>({height:document.documentElement.scrollHeight,viewport:innerHeight,width:document.documentElement.scrollWidth,anchors:[...document.querySelectorAll(".pf-calc-amount,.pf-unified-category,.pf-account-fields,.pf-calculator,.pf-entry-option-actions")].map(e=>{const r=e.getBoundingClientRect();return [e.className,Math.round(r.top),Math.round(r.height),Math.round(r.bottom)]}),overflow:[...document.querySelectorAll("form input,form select,form button")].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&(r.right>innerWidth+1||r.x<-1)}).map(e=>e.name||e.textContent)})''')
  small=pg.evaluate('''()=>[...document.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=hidden]):not([type=file]),select,textarea')].filter(e=>!e.disabled&&e.getBoundingClientRect().width>0&&e.getBoundingClientRect().height>0&&parseFloat(getComputedStyle(e).fontSize)<16).map(e=>[e.name,getComputedStyle(e).fontSize])''')
  assert not small,(name,small)
  print(name,a,flush=True);assert a['width']<=430 and a['height']<=a['viewport'] and not a['overflow'],a
  if os.environ.get('FINANCE_TEST_SCREENSHOTS'): pg.screenshot(path=os.path.join(os.environ['FINANCE_TEST_SCREENSHOTS'],name+'.png'),full_page=True)
  return a
 viewport(932,59,34)
 pg.locator('select[name=categoryId]').select_option('groceries')
 first=report('expense')
 # Fast touchscreen taps must each register, with no double-tap magnification.
 key=pg.locator('[data-calc-key="1"]')
 assert key.evaluate('(e)=>getComputedStyle(e).touchAction')=='manipulation'
 assert pg.locator('.pf-calculator').evaluate('(e)=>getComputedStyle(e).touchAction')=='manipulation'
 box=key.bounding_box()
 for _ in range(5): pg.touchscreen.tap(box['x']+box['width']/2,box['y']+box['height']/2)
 assert pg.locator('[name=amount]').input_value()=='11111'
 assert pg.evaluate('visualViewport.scale')==1
 assert 'user-scalable=no' not in pg.locator('meta[name=viewport]').get_attribute('content')
 pg.locator('[data-calc-key="C"]').click()
 assert pg.locator('[name=tipAmount]').is_disabled()
 assert pg.locator('[name=tipAmount]').get_attribute('placeholder') is None
 assert pg.locator('[data-tip-row]').evaluate('(e)=>getComputedStyle(e).backgroundColor')=='rgb(226, 217, 202)'
 warnings=[]
 pg.on('dialog',lambda d:warnings.append(d.message))
 assert pg.locator('[data-reimburse-full]').is_disabled()
 assert pg.locator('[name=reimbursementExpected]').is_disabled()
 assert pg.locator('[data-reimburse-row]').evaluate('(e)=>getComputedStyle(e).backgroundColor')=='rgb(226, 217, 202)'
 assert pg.locator('[data-entry-recurrence]').is_disabled()
 assert pg.locator('[data-entry-recurrence]').evaluate('(e)=>getComputedStyle(e).backgroundColor')=='rgb(226, 217, 202)'
 pg.locator('[data-calc-key="2"]').click()
 assert pg.locator('[data-reimburse-full]').is_enabled() and pg.locator('[name=reimbursementExpected]').is_enabled()
 assert pg.locator('[name=payee]').input_value()==''
 assert pg.locator('[name=subcategory]').input_value()==''
 assert pg.locator('[data-entry-recurrence]').is_enabled()
 pg.locator('[data-entry-recurrence]').click()
 # Verify the visible order and entire custom-interval popup on real mobile-sized layouts.
 modal=pg.locator('.pf-recurrence-dialog')
 modal.locator('[name=frequency]').select_option('custom')
 modal.locator('[name=intervalCount]').fill('3')
 modal.locator('[name=intervalUnit]').select_option('months')
 for h,t,bot in [(932,59,34),(873,0,34),(873,0,0)]:
  viewport(h,t,bot)
  geometry=modal.evaluate('''e=>{const r=e.getBoundingClientRect(),b=e.querySelector('.pf-recurrence-body'),control=n=>e.querySelector('[name="'+n+'"]').getBoundingClientRect(),f=e.querySelector('footer').getBoundingClientRect();return {top:r.top,bottom:r.bottom,left:r.left,right:r.right,scroll:b.scrollHeight-b.clientHeight,order:[...e.querySelectorAll('input,select')].slice(0,7).map(x=>x.name),frequencyBottom:control('frequency').bottom,intervalTop:control('intervalCount').top,intervalBottom:control('intervalCount').bottom,recordingTop:control('mode').top,footerBottom:f.bottom,fonts:[...e.querySelectorAll('input,select')].filter(x=>x.getBoundingClientRect().width>0).map(x=>parseFloat(getComputedStyle(x).fontSize))}}''')
  print('recurrence custom',h,t,bot,geometry,flush=True)
  assert geometry['top']>=max(5,t)+26-1 and geometry['bottom']<=h-max(16,bot)+1 and geometry['left']>=0 and geometry['right']<=430,geometry
  assert geometry['scroll']<=1 and geometry['footerBottom']<=geometry['bottom'] and min(geometry['fonts'])>=16,geometry
  assert geometry['order']==['recurringName','kind','dueDate','frequency','intervalCount','intervalUnit','mode'],geometry
  assert geometry['frequencyBottom']<geometry['intervalTop'] and geometry['intervalBottom']<geometry['recordingTop'],geometry
 viewport(932,59,34)
 if os.environ.get('FINANCE_TEST_SCREENSHOTS'): pg.screenshot(path=os.path.join(os.environ['FINANCE_TEST_SCREENSHOTS'],'recurring-custom.png'))
 pg.get_by_role('button',name='Use recurring setup').click()
 assert 'filled' in pg.locator('[data-entry-recurrence]').get_attribute('class')
 pg.locator('[data-entry-recurrence]').click()
 assert modal.locator('[name=frequency]').input_value()=='custom'
 assert modal.locator('[name=intervalCount]').input_value()=='3'
 assert modal.locator('[name=intervalUnit]').input_value()=='months'
 modal.locator('[name=kind]').select_option('installment')
 modal.locator('[name=installmentTotal]').fill('10')
 modal.locator('[name=installmentCount]').fill('4')
 modal.locator('[data-installment-calc]').click()
 assert modal.locator('[name=installmentRegular]').input_value()=='2.00'
 geometry=modal.evaluate('''e=>{const r=e.getBoundingClientRect(),f=e.querySelector('footer').getBoundingClientRect(),b=e.querySelector('.pf-recurrence-body');return {top:r.top,bottom:r.bottom,footerBottom:f.bottom,scroll:b.scrollHeight-b.clientHeight}}''')
 print('recurrence installment',geometry,flush=True)
 assert geometry['top']>=85-1 and geometry['bottom']<=898+1 and geometry['footerBottom']<=geometry['bottom'],geometry
 modal.locator('[name=kind]').select_option('repeat')
 pg.get_by_role('button',name='Do not repeat').click()
 pg.locator('select[name=categoryId]').select_option('')
 assert pg.locator('[data-entry-recurrence]').is_disabled()
 pg.locator('select[name=categoryId]').select_option('groceries')
 assert pg.locator('[data-entry-recurrence]').is_enabled()
 pg.locator('[data-calc-key="C"]').click()
 assert pg.locator('[data-entry-recurrence]').is_disabled()

 split=pg.locator('.pf-highlight-toggle').filter(has=pg.locator('[name=splitPayment]'))
 assert split.locator('input').evaluate('(e)=>getComputedStyle(e).opacity')=='0'
 assert split.locator('input').is_disabled() and pg.locator('[data-split-toggle]').is_disabled()
 assert split.evaluate('(e)=>getComputedStyle(e).backgroundColor')=='rgb(226, 217, 202)'
 pg.locator('[data-calc-key="2"]').click()
 pg.locator('[data-calc-key="0"]').click()
 assert split.locator('input').is_enabled() and pg.locator('[data-split-toggle]').is_enabled()
 pg.locator('[data-split-toggle]').click()
 selected_cat=pg.locator('[data-entry-popup="split-category"]')
 assert pg.locator('.pf-unified-category select[name=categoryId]').input_value()=='groceries'
 assert pg.locator('[name=splitCategory0]').input_value()=='groceries'
 selected_cat.get_by_role('button',name='Done',exact=True).click()
 assert selected_cat.count()==0 and pg.locator('.pf-unified-category select[name=categoryId]').input_value()=='groceries'
 split.click()
 paypopup=pg.locator('[data-entry-popup="split-payment"]')
 assert paypopup.evaluate('(e)=>e.open') and 'filled' not in split.get_attribute('class')
 assert pg.locator('.pf-account-date .pf-field').first.locator('span').inner_text()=='Account'
 assert pg.locator('[data-entry-recurrence]').count()==1
 popup_fits(paypopup)
 paypopup.get_by_role('button',name='Done',exact=True).click()
 assert paypopup.count()==0 and 'filled' not in split.get_attribute('class') and pg.locator('[name=paymentAmount0]').count()==0
 split.click()
 assert pg.locator('[name=paymentAccount1]').is_disabled() and pg.locator('[name=paymentAmount1]').is_disabled() and paypopup.locator('[data-payment-fill]').is_disabled() and paypopup.locator('[data-payment-add]').is_disabled()
 pg.locator('[name=paymentAmount0]').fill('8')
 assert pg.locator('[name=paymentAccount1]').is_enabled() and pg.locator('[name=paymentAmount1]').is_enabled()
 paypopup.get_by_role('button',name='Done',exact=True).click()
 assert paypopup.evaluate('(e)=>e.open') and pg.locator('[data-detail-error="split-payment"]').is_visible()
 assert paypopup.locator('[data-payment-fill]').count()==1
 pg.locator('[name=paymentAmount1]').fill('7')
 paypopup.locator('[data-payment-add]').click()
 assert pg.locator('[name=paymentAmount2]').is_enabled()
 pg.locator('[name=paymentAmount1]').fill('')
 assert pg.locator('[name=paymentAmount2]').is_disabled()
 pg.locator('[name=paymentAmount1]').fill('7')
 assert pg.locator('[name=paymentAmount2]').is_enabled()
 assert paypopup.locator('[data-payment-fill]').count()==1 and paypopup.locator('[data-payment-fill]').get_attribute('data-payment-fill')=='2'
 paypopup.locator('[data-payment-fill="2"]').click()
 assert pg.locator('[name=paymentAmount2]').input_value()=='5'
 paypopup.locator('[data-payment-remove="2"]').click()
 assert paypopup.locator('[data-payment-fill]').count()==1 and paypopup.locator('[data-payment-fill]').get_attribute('data-payment-fill')=='1'
 paypopup.locator('[data-payment-fill="1"]').click()
 assert pg.locator('[name=paymentAmount1]').input_value()=='12'
 paypopup.get_by_role('button',name='Done',exact=True).click()
 assert not paypopup.evaluate('(e)=>e.open') and 'filled' in split.get_attribute('class')
 assert pg.locator('.pf-account-date .pf-field').first.locator('span').inner_text()=='Account'
 assert pg.locator('[data-split-account-summary]').inner_text()=='Split accounts'
 assert report('split-payment-closed')['anchors'][:3]==first['anchors'][:3]
 split.click()
 assert paypopup.evaluate('(e)=>e.open') and pg.locator('[name=paymentAmount0]').input_value()=='8'
 pg.locator('[name=paymentAmount0]').fill('9')
 paypopup.get_by_role('button',name='Close').click()
 split.click()
 assert pg.locator('[name=paymentAmount0]').input_value()=='8'
 original_primary=pg.locator('[name=paymentAccount0]').input_value()
 new_primary=pg.locator('[name=paymentAccount0] option').evaluate_all('(options)=>options.find(e=>e.value && e.value!=='+repr(original_primary)+').value')
 pg.locator('[name=paymentAccount0]').select_option(new_primary)
 assert pg.locator('[name=paymentAmount0]').input_value()==''
 pg.locator('[name=paymentAmount0]').fill('8')
 paypopup.get_by_role('button',name='Done',exact=True).click()
 assert pg.locator('[data-split-account-summary]').inner_text()=='Split accounts'
 assert pg.locator('[name=accountId]').input_value()==new_primary
 split.click()
 paypopup.get_by_role('button',name='Remove split').click()
 assert pg.locator('[name=accountId]').input_value()==new_primary
 assert 'filled' not in split.get_attribute('class') and pg.locator('[name=paymentAmount0]').count()==0
 pg.locator('[name=accountId]').select_option('bank')
 pg.locator('[data-calc-key="C"]').click()
 # Currency stays where it was until explicitly chosen; changing it never expands the main form.
 pg.locator('[data-calc-currency]').click()
 curpopup=pg.locator('[data-entry-popup="currency"]')
 assert curpopup.evaluate('(e)=>e.open') and pg.locator('[name=currency]').input_value()=='USD'
 pg.locator('[name=currency]').select_option('LBP')
 assert curpopup.evaluate('(e)=>e.open') and pg.locator('[name=accountAmount]').is_visible()
 popup_fits(curpopup)
 curpopup.get_by_role('button',name='Done',exact=True).click()
 assert not curpopup.evaluate('(e)=>e.open') and not pg.locator('[name=accountAmount]').is_visible()
 assert report('currency-closed')['anchors'][:3]==first['anchors'][:3]
 pg.locator('[data-calc-currency]').click()
 pg.locator('[name=currency]').select_option('USD')
 curpopup.get_by_role('button',name='Done',exact=True).click()
 pg.locator('select[name=categoryId]').select_option('')
 pg.locator('[data-calc-key="2"]').click()
 pg.locator('[data-calc-key="0"]').click()
 assert pg.locator('[data-split-toggle]').is_enabled() and split.locator('input').is_enabled()
 pg.locator('[data-split-toggle]').click()
 catpopup=pg.locator('[data-entry-popup="split-category"]')
 assert catpopup.evaluate('(e)=>e.open') and 'filled' not in pg.locator('[data-split-toggle]').get_attribute('class')
 assert pg.locator('.pf-unified-category select[name=categoryId]').input_value()==''
 assert pg.locator('.pf-unified-category .pf-entry-readonly').count()==0
 popup_fits(catpopup)
 catpopup.get_by_role('button',name='Done',exact=True).click()
 assert catpopup.count()==0 and pg.locator('select[name=categoryId]').input_value()==''
 pg.locator('[data-split-toggle]').click()
 pg.locator('[name=splitCategory0]').select_option('groceries')
 assert pg.locator('.pf-unified-category select[name=categoryId]').input_value()==''
 assert pg.locator('[name=splitCategory1]').is_disabled() and pg.locator('[name=splitAmount1]').is_disabled() and catpopup.locator('[data-split-fill]').is_disabled()
 pg.locator('[name=splitAmount0]').fill('17')
 assert pg.locator('[name=splitCategory1]').is_enabled()
 assert pg.locator('[name=splitCategory1] option[value=groceries]').count()==0
 pg.locator('[name=splitCategory1]').select_option('home')
 assert pg.locator('[name=splitCategory0] option[value=home]').count()==0
 pg.locator('[data-split-fill="1"]').click()
 assert pg.locator('[name=splitAmount1]').input_value()=='3'
 pg.locator('[name=splitAmount1]').fill('2')
 catpopup.locator('[data-split-add]').click()
 assert pg.locator('[name=splitCategory2]').is_enabled()
 pg.locator('[name=splitAmount1]').fill('')
 assert pg.locator('[name=splitCategory2]').is_disabled()
 pg.locator('[name=splitAmount1]').fill('2')
 assert pg.locator('[name=splitCategory2] option[value=groceries], [name=splitCategory2] option[value=home]').count()==0
 pg.locator('[name=splitCategory2]').select_option('health')
 assert pg.locator('[name=splitCategory0] option[value=health], [name=splitCategory1] option[value=health]').count()==0
 assert catpopup.locator('[data-split-fill]').count()==1 and catpopup.locator('[data-split-fill]').get_attribute('data-split-fill')=='2'
 catpopup.locator('[data-split-remove="2"]').click()
 assert pg.locator('[name=splitCategory0] option[value=health], [name=splitCategory1] option[value=health]').count()==2
 assert catpopup.locator('[data-split-fill]').count()==1 and catpopup.locator('[data-split-fill]').get_attribute('data-split-fill')=='1'
 catpopup.locator('[data-split-add]').click()
 pg.locator('[name=splitCategory2]').select_option('health')
 pg.locator('[data-split-fill="2"]').click()
 assert pg.locator('[name=splitAmount2]').input_value()=='1'
 assert 'Balanced' in catpopup.locator('[data-split-total]').inner_text()
 popup_fits(catpopup)
 catpopup.get_by_role('button',name='Done',exact=True).click()
 assert not catpopup.evaluate('(e)=>e.open') and 'filled' in pg.locator('[data-split-toggle]').get_attribute('class')
 assert pg.locator('.pf-unified-category .pf-entry-readonly').inner_text()=='Split categories'
 pg.locator('[data-split-toggle]').click()
 assert pg.locator('[name=splitAmount1]').input_value()=='2'
 assert pg.locator('[name=splitAmount2]').input_value()=='1'
 catpopup.get_by_role('button',name='Remove split').click()
 assert pg.locator('select[name=categoryId]').input_value()=='groceries'
 change=pg.locator('.pf-highlight-toggle').filter(has=pg.locator('[name=cashChange]'))
 if change.count():
  change.click()
  chpopup=pg.locator('[data-entry-popup="cash-change"]')
  assert chpopup.evaluate('(e)=>e.open')
  popup_fits(chpopup)
  chpopup.get_by_role('button',name='Done',exact=True).click()
  assert chpopup.count()==0 and 'filled' not in change.get_attribute('class')
  change.click()
  if not pg.locator('[name=changeAccountId]').input_value():
   pg.locator('[name=changeAccountId]').select_option(index=1)
  pg.locator('[name=changeTender]').fill('26')
  pg.locator('[name=changeReceived]').fill('537000')
  chpopup.get_by_role('button',name='Done',exact=True).click()
  assert not chpopup.evaluate('(e)=>e.open') and 'filled' in change.get_attribute('class')
  change.click()
  assert chpopup.evaluate('(e)=>e.open') and pg.locator('[name=changeTender]').input_value()=='26'
  chpopup.get_by_role('button',name='Remove change').click()
 pg.locator('[data-calc-key="C"]').click()

 pg.locator('[data-sub-picker]').click()
 assert pg.locator('[data-entry-popup="subs"]').evaluate('(e)=>e.open')
 pg.locator('[data-sub-list-value="Market"]').click()
 assert pg.locator('[data-sub-chip]').first.get_attribute('data-sub-chip')=='Market'
 pg.locator('[data-open-entry-popup="note"]').click()
 pg.locator('[name=note]').fill('Shopping for Christmas')
 pg.locator('button[data-popup-done="note"]').click()
 assert 'filled' in pg.locator('[data-open-entry-popup="note"]').get_attribute('class')
 pg.locator('[data-open-entry-popup="note"]').click()
 pg.locator('[name=note]').fill('discarded')
 pg.locator('button[data-popup-cancel="note"]').last.click()
 assert pg.locator('[name=note]').input_value()=='Shopping for Christmas'
 pg.locator('[data-open-entry-popup="tags"]').click()
 pg.locator('[data-tag-pick="Christmas"]').click()
 assert pg.locator('[data-entry-popup="tags"]').evaluate('(e)=>e.open')
 pg.locator('button[data-popup-done="tags"]').last.click()
 assert 'Christmas' in pg.locator('[data-open-entry-popup="tags"]').inner_text()
 pg.locator('[data-open-entry-popup="receipt"]').click()
 assert pg.locator('[data-entry-popup="receipt"]').evaluate('(e)=>e.open')
 import base64
 pg.locator('[data-receipt-file]').set_input_files({'name':'demo.png','mimeType':'image/png','buffer':base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==')})
 pg.locator('[data-receipt-view="0"]').wait_for()
 assert 'filled' in pg.locator('[data-open-entry-popup="receipt"]').get_attribute('class')
 pg.locator('button[data-popup-done="receipt"]').last.click()
 pg.locator('[data-payee-picker]').click()
 pg.locator('[data-payee-value]').first.click()
 assert pg.locator('[data-entry-recurrence]').is_disabled()
 pg.locator('[data-calc-key="2"]').click()
 assert pg.locator('[data-entry-recurrence]').is_enabled()
 pg.locator('[data-calc-key="0"]').click()
 assert pg.locator('[name=tipAmount]').is_enabled()
 pg.locator('[name=tipAmount]').evaluate("(e,v)=>{e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))}",'21')
 assert pg.locator('[name=tipAmount]').input_value()==''
 assert pg.locator('[data-tip-warning]').is_visible() and 'Tip cannot exceed' in pg.locator('[data-tip-warning]').inner_text()
 pg.locator('[name=tipAmount]').evaluate("(e,v)=>{e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))}",'2')
 assert not pg.locator('[data-tip-warning]').is_visible()
 pg.locator('[name=tipAmount]').evaluate("(e,v)=>{e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))}",'25')
 assert pg.locator('[name=tipAmount]').input_value()=='2'
 assert pg.locator('[data-tip-warning]').is_visible()
 pg.locator('[name=tipAmount]').evaluate("(e,v)=>{e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))}",'3')
 assert not pg.locator('[data-tip-warning]').is_visible()
 pg.locator('[name=tipAmount]').evaluate("(e,v)=>{e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))}",'2')
 assert pg.locator('[name=tipAmount]').evaluate('(e)=>parseFloat(getComputedStyle(e).fontSize)')>=16
 pg.locator('[name=tipAmount]').blur()
 assert pg.evaluate('visualViewport.scale')==1
 assert 'filled' in pg.locator('[data-tip-row]').get_attribute('class')
 assert pg.locator('[data-tip-row]').evaluate('(e)=>getComputedStyle(e).backgroundImage')==transfer_fill
 pg.locator('[name=tipAmount]').evaluate("(e,v)=>{e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))}",'')
 assert 'filled' not in pg.locator('[data-tip-row]').get_attribute('class')
 pg.locator('[name=tipAmount]').evaluate("(e,v)=>{e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))}",'2')
 assert pg.locator('[name=reimbursementExpected]').is_enabled()
 assert pg.locator('[name=reimbursementExpected]').get_attribute('placeholder') is None
 pg.locator('[data-reimburse-full]').click()
 assert pg.locator('[name=reimbursementExpected]').input_value()=='20'
 assert 'filled' in pg.locator('[data-reimburse-row]').get_attribute('class')
 pg.locator('[data-reimburse-full]').click()
 assert pg.locator('[name=reimbursementExpected]').input_value()==''
 assert 'filled' not in pg.locator('[data-reimburse-row]').get_attribute('class')
 assert pg.locator('[data-reimburse-full]').get_attribute('aria-pressed')=='false'
 pg.locator('[data-reimburse-full]').click()
 pg.locator('[name=reimbursementExpected]').evaluate("(e,v)=>{e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))}",'10')
 insets=pg.evaluate('''()=>['[data-tip-row]','[data-reimburse-row]'].map(s=>{const e=document.querySelector(s),r=e.getBoundingClientRect(),a=e.querySelector('input').getBoundingClientRect();return [Math.round(a.top-r.top),Math.round(r.bottom-a.bottom),Math.round(r.height)]})''')
 assert insets[0]==insets[1] and insets[0][0]==insets[0][1],insets
 assert pg.evaluate("Math.round(document.querySelector('[data-reimburse-row]').getBoundingClientRect().top-document.querySelector('[data-tip-row]').getBoundingClientRect().bottom)")==5
 report('expense-filled')
 pg.locator('[data-calc-key="C"]').click()
 assert pg.locator('[data-entry-recurrence]').is_disabled()
 pg.locator('[data-calc-key="2"]').click()
 pg.locator('[data-calc-key="0"]').click()
 assert pg.locator('[data-entry-recurrence]').is_enabled()
 pg.locator('[data-entry-recurrence]').click()
 pg.get_by_role('button',name='Use recurring setup').click()
 assert 'filled' in pg.locator('[data-entry-recurrence]').get_attribute('class')
 pg.locator('[data-entry-recurrence]').click()
 pg.get_by_role('button',name='Do not repeat').click()
 assert 'filled' not in pg.locator('[data-entry-recurrence]').get_attribute('class')
 pg.locator('[data-kind="income"]').click()
 pg.locator('select[name=incomeCategoryId]').select_option('demo-salary')
 assert pg.locator('[data-income-context]').count()==1
 income=report('income')
 assert first['anchors'][:3]==income['anchors'][:3],(first,income)
 pg.locator('[data-sub-picker]').click()
 pg.locator('[data-sub-list-value="Monthly salary"]').click()
 assert pg.locator('[name=incomeSubcategory]').input_value()=='Monthly salary'
 pg.locator('[data-kind="refund"]').click()
 pg.locator('select[name=categoryId]').select_option('groceries')
 refund=report('refund')
 pg.locator('[data-refund-link]').click()
 pg.locator('[data-refund-search]').fill('Demo retailer')
 pg.locator('[data-refund-source]').first.click()
 assert 'Refundable' in pg.locator('[data-refund-context]').inner_text()
 report('refund-linked')
 pg.locator('[data-refund-unlink]').click()
 assert 'Link original expense' in pg.locator('[data-refund-context]').inner_text()

 assert first['anchors'][:3]==refund['anchors'][:3],(first,refund)
 viewport(873,0,34);rs=report('refund-system')
 pg.locator('[data-kind="expense"]').click()
 pg.locator('select[name=categoryId]').select_option('groceries')
 es=report('expense-system')
 assert rs['anchors'][:3]==es['anchors'][:3],(rs,es)
 viewport(873,0,0);report('expense-system-zero')
 # Confirm the actual form submits with the dialog fields still in the form.
 pg.locator('[data-calc-key="C"]').click()
 pg.locator('[data-calc-key="2"]').click()
 pg.locator('[data-calc-key="3"]').click()
 pg.locator('[data-payee-picker]').click()
 pg.locator('[data-payee-value]').first.click()
 pg.locator('.pf-calc-save').click()
 pg.locator('.pf-account-ledger').wait_for()
 assert not pg.locator('.pf-entry-error:visible').count()
 pg.locator('[data-account-expense]').click()
 pg.locator('[data-kind="refund"]').click()
 pg.locator('[data-refund-link]').click()
 pg.locator('[data-refund-search]').fill('Demo retailer')
 pg.locator('[data-refund-source]').first.click()
 source=pg.locator('[data-refund-context]').inner_text()
 assert 'Refundable' in source
 pg.locator('[data-calc-key="1"]').click()
 pg.locator('.pf-calc-save').click()
 pg.locator('.pf-account-ledger').wait_for()
 pg.locator('.pf-ledger-row').first.click()
 assert 'Refundable' in pg.locator('[data-refund-context]').inner_text()
 print('linked refund save and reopen passed',flush=True)
 # Save actions share the mandatory-category/amount gate and accept missing payees.
 pg.locator('[data-entry-back]').click()
 pg.locator('[data-account-expense]').click()
 save=pg.locator('.pf-calc-save');another=pg.locator('[data-save-another]')
 assert save.is_disabled() and another.is_disabled()
 assert save.evaluate('(e)=>getComputedStyle(e).backgroundColor')=='rgb(226, 217, 202)'
 pg.locator('[data-calc-key="7"]').click()
 assert save.is_disabled() and another.is_disabled()
 pg.locator('select[name=categoryId]').select_option('groceries')
 assert save.is_enabled() and another.is_enabled()
 pg.locator('[name=tipAmount]').evaluate("(e,v)=>{e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))}",'5')
 pg.locator('[data-calc-key="C"]').click()
 assert pg.locator('[name=tipAmount]').is_disabled()
 assert pg.locator('[data-reimburse-full]').is_disabled() and pg.locator('[name=reimbursementExpected]').is_disabled()
 pg.locator('[data-calc-key="3"]').click()
 assert pg.locator('[data-reimburse-full]').is_enabled() and pg.locator('[name=reimbursementExpected]').is_enabled()
 assert pg.locator('[data-tip-warning]').is_visible()
 save.click()
 msg=pg.locator('[data-transaction-error]')
 assert msg.is_visible() and 'cannot exceed' in msg.inner_text()
 assert msg.evaluate('(e)=>{let r=e.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight}')
 another.click()
 assert msg.is_visible() and 'cannot exceed' in msg.inner_text()
 pg.locator('[name=tipAmount]').evaluate("(e,v)=>{e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))}",'')
 assert not msg.is_visible()
 pg.locator('[data-calc-key="C"]').click()
 pg.locator('[data-calc-key="7"]').click()
 assert pg.locator('[name=payee]').input_value()==''
 assert pg.locator('[name=accountId] option[value=""]').count()==0
 date=pg.locator('[name=date]').input_value()
 pg.locator('[name=date]').evaluate("e=>{e.value='';e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))}")
 assert pg.locator('[name=date]').input_value()==date
 pg.locator('[data-entry-recurrence]').click()
 pg.locator('.pf-recurrence-dialog [name=recurringName]').fill('QA no payee recurring')
 pg.locator('.pf-recurrence-dialog [name=frequency]').select_option('custom')
 pg.locator('.pf-recurrence-dialog [name=intervalCount]').fill('3')
 pg.get_by_role('button',name='Use recurring setup').click()
 warnings.clear()
 another.click()
 pg.locator('.pf-calc-save').wait_for()
 assert not any('discard other unsaved' in w for w in warnings),warnings
 assert pg.locator('[name=amount]').input_value()=='' and save.is_disabled()
 assert pg.locator('[name=payee]').input_value()==''
 pg.locator('[data-kind="income"]').click()
 pg.locator('[data-calc-key="8"]').click()
 assert save.is_disabled() and another.is_disabled()
 pg.locator('select[name=incomeCategoryId]').select_option('demo-salary')
 assert save.is_enabled() and another.is_enabled()
 save.click()
 pg.locator('.pf-account-ledger').wait_for()
 pg.locator('[data-account-expense]').click()
 pg.locator('[data-kind="refund"]').click()
 pg.locator('[data-calc-key="1"]').click()
 pg.locator('select[name=categoryId]').select_option('groceries')
 assert save.is_enabled() and another.is_enabled()
 save.click()
 pg.locator('.pf-account-ledger').wait_for()
 print('optional payee, Save & add another, category gates, preserved date and no extra draft warning passed',flush=True)
 pg.locator('[data-account-expense]').click()
 pg.locator('select[name=categoryId]').select_option('groceries')
 pg.locator('[data-calc-currency]').click()
 pg.locator('[name=currency]').select_option('LBP')
 curpopup.get_by_role('button',name='Done',exact=True).click()
 pg.locator('[name=amount]').fill('895000')
 pg.locator('.pf-calc-save').click()
 assert curpopup.evaluate('(e)=>e.open'), 'Missing currency details should reopen popup on save'
 pg.locator('[name=accountAmount]').fill('10')
 pg.locator('[name=fx]').fill('89500')
 curpopup.get_by_role('button',name='Done',exact=True).click()
 pg.locator('.pf-calc-save').click()
 pg.locator('.pf-account-ledger').wait_for()
 print('cross-currency save through popup passed',flush=True)
 pg.locator('[data-account-transfer]').click()
 pg.locator('[name=toAccountId]').select_option('cash')
 pg.locator('[name=amount]').fill('5')
 pg.locator('[name=withTransferFee]').check()
 fee=pg.locator('[data-entry-popup="transfer-fee"]')
 assert fee.evaluate('(e)=>e.open')
 popup_fits(fee)
 pg.locator('[name=feeAmount]').fill('1')
 pg.locator('[name=feeCategoryId]').select_option('bills')
 assert fee.evaluate('(e)=>e.open')
 fee.get_by_role('button',name='Done',exact=True).click()
 assert not fee.evaluate('(e)=>e.open')
 pg.locator('[name=withTransferFee]').click()
 assert fee.evaluate('(e)=>e.open') and pg.locator('[name=feeAmount]').input_value()=='1'
 fee.get_by_role('button',name='Done',exact=True).click()
 pg.locator('.pf-calc-save').click()
 pg.locator('.pf-account-ledger').wait_for()
 print('transfer fee popup save passed',flush=True)
 b.close()
