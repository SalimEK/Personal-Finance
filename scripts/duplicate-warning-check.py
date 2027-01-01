"""Browser regression for the duplicate advisory, using only isolated demo records."""
import os
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,headless=True,args=['--no-sandbox','--disable-gpu','--disable-dev-shm-usage'])
    page=browser.new_page(viewport={'width':430,'height':932},is_mobile=True,has_touch=True)
    warnings=[]
    accept=False
    def dialog(d):
        warnings.append(d.message)
        if accept: d.accept()
        else: d.dismiss()
    page.on('dialog',dialog)
    page.goto(os.environ.get('FINANCE_TEST_URL','http://127.0.0.1:4173/'))
    page.get_by_role('button',name='Settings',exact=True).click()
    page.locator('details[data-detail=\"settings:demo\"] > summary').click();page.get_by_role('button',name='Explore demo',exact=True).click()
    page.locator('.account-coin[data-account="bank"]').click()
    def begin(category,date='2026-12-28'):
        page.locator('[data-account-expense]').click()
        page.locator('[name=categoryId]').select_option(category)
        page.locator('[name=amount]').fill('51.77')
        page.locator('[name=date]').fill(date)
    def save():
        page.locator('.pf-calc-save').click()
    def ledger():
        page.locator('.pf-account-ledger').wait_for()
    begin('groceries');save();ledger()
    begin('home');save();ledger()
    begin('groceries','2026-12-27');save();ledger()
    assert warnings==[],warnings
    begin('groceries');save()
    assert len(warnings)==1 and 'Possible duplicate' in warnings[0] and 'category' in warnings[0],warnings
    assert page.locator('[name=amount]').input_value()=='51.77'
    assert page.locator('[name=categoryId]').input_value()=='groceries'
    accept=True
    page.locator('[data-save-another]').click()
    assert len(warnings)==2 and 'Possible duplicate' in warnings[1],warnings
    assert page.locator('[name=amount]').input_value()==''
    print('Same amount, different category/date saves normally; exact matches warn; cancel retains draft and intentional Save & add another succeeds.')
    browser.close()
