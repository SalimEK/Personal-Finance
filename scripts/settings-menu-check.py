"""Compact Settings regression; runs against fresh fictional browser data."""
import os
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
    for width in [430,375,320]:
        page=browser.new_page(viewport={'width':width,'height':932},device_scale_factor=2,is_mobile=True,has_touch=True)
        page.goto(os.environ.get('FINANCE_TEST_URL','http://127.0.0.1:4173/'))
        page.evaluate("document.documentElement.style.setProperty('--finance-form-top','59px');document.documentElement.style.setProperty('--finance-form-bottom','34px')")
        page.get_by_role('button',name='Settings',exact=True).click()
        def section(key): return page.locator(f'details[data-detail="settings:{key}"]')
        def expand(key):
            d=section(key)
            if not d.evaluate('e=>e.open'): d.locator('summary').click()
            return d
        assert page.locator('.pf-settings-group').count()==4
        assert page.locator('.pf-settings-menu-item').count()==12
        assert page.locator('.pf-settings-menu-item[open]').count()==0
        assert page.evaluate('document.documentElement.scrollWidth')<=width
        if width==430: assert page.locator('.pf-settings-group').last.bounding_box()['y']+page.locator('.pf-settings-group').last.bounding_box()['height']<=page.locator('#nav').bounding_box()['y']
        page.evaluate('document.fonts.ready')
        if width==430:
            page.screenshot(path='/tmp/finance93-settings-overview.jpg',type='jpeg',quality=94)
        real=page.evaluate("localStorage.getItem('personal-finance.v1.real')")
        expand('demo').get_by_role('button',name='Explore demo',exact=True).click()
        page.get_by_role('button',name='Settings',exact=True).click()
        demo=expand('demo')
        reset=demo.get_by_role('button',name='Reset demo data',exact=True)
        demo.locator('summary').scroll_into_view_if_needed()
        update=expand('updates').get_by_role('button',name='Check for updates',exact=True)
        style=lambda e:e.evaluate('e=>[getComputedStyle(e).backgroundImage,getComputedStyle(e).color,getComputedStyle(e).boxShadow]')
        assert style(reset)==style(update),(style(reset),style(update))
        if width==430:
            page.evaluate("window.scrollTo(0,document.querySelector('[data-detail=\"settings:demo\"]').getBoundingClientRect().top+window.scrollY-110)")
            page.screenshot(path='/tmp/finance93-settings-demo.jpg',type='jpeg',quality=94)
        reset.click()
        assert demo.get_by_text('Replace only your demo data with the original sample records?').is_visible()
        demo.get_by_role('button',name='Cancel',exact=True).click()
        assert not demo.get_by_text('Replace only your demo data with the original sample records?').is_visible()
        reset.click();demo.get_by_role('button',name='Confirm',exact=True).click()
        assert section('demo').evaluate('e=>e.open')
        assert page.evaluate("localStorage.getItem('personal-finance.v1.real')")==real
        assert page.get_by_role('status').get_by_text('Demo reset.',exact=True).count() or page.locator('.pf-setting-notice').inner_text()=='Demo reset.'
        # Test real section edit and an existing Home -> backup deep link.
        expand('backup').get_by_role('button',name='Weekly',exact=True).click()
        assert section('backup').evaluate('e=>e.open')
        page.get_by_role('button',name='‹ Back',exact=True).click()
        page.locator('[data-backup-reminder]').click()
        assert section('backup').evaluate('e=>e.open')
        assert section('backup').get_by_role('button',name='Confirm external copy verified').is_visible()
        # Expand each group item and verify no horizontal overflow or render errors.
        for key in ('pay-cycle','entry','currency','lists','privacy','reminders','backup','csv','storage','demo','updates','legal'):
            d=expand(key)
            assert d.locator('.pf-settings-menu-content').is_visible()
            assert page.evaluate('document.documentElement.scrollWidth')<=width,(width,key)
            d.locator('summary').click()
        assert page.locator('#error-home').count()==0
        print(f'{width}px: 12 sections, demo reset guarded and styled, state and backup deep link preserved',flush=True)
        page.close()
    browser.close()
