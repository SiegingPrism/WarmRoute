"""Real, isolated browser sessions against a fresh SQLite server."""
from playwright.sync_api import sync_playwright, expect
import csv

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/chromium', args=['--no-sandbox'])
    errors = []
    def tab(w):
        t = b.new_page(viewport={'width':w,'height':900})
        t.on("pageerror",lambda e: errors.append(str(e)))
        t.set_default_timeout(6000)
        t.goto('http://localhost:3001',wait_until='domcontentloaded')
        t.locator('#role').wait_for()
        return t
    t=tab(1280)
    t.locator('#layers button').nth(1).click()
    expect(t.locator('#map .pin.hot')).to_have_count(2)
    t.locator('#expandMap').click()
    assert t.locator('#atlas').bounding_box()['width']>1200
    t.keyboard.press('Escape')
    t.locator('.tools button').first.click()
    t.fill('#query','patel')
    t.locator('#results button').click()
    expect(t.locator('.leaflet-popup').last).to_contain_text('Patel')
    t.locator('#newsite').click()
    t.locator('#pinboard').click(position={'x':150,'y':85})
    assert 28.4<float(t.input_value('#lat'))<28.9
    t.keyboard.press('Escape')
    t.locator('nav button').nth(3).click()
    t.select_option('#scope','urgent')
    expect(t.locator('#list .stock:visible')).to_have_count(2)
    t.fill('#filterText','pahar')
    expect(t.locator('#list .stock:visible')).to_have_count(1)
    t.locator('#list .stock:visible button').last.click()
    expect(t.locator('.leaflet-popup').last).to_contain_text('Paharganj')
    t.locator('#dispatch button').click()
    t.fill('#capacity','10')
    t.select_option('#allocation','split')
    t.select_option('#startHub','1')
    expect(t.locator('#itinerary ol li').first).to_contain_text('Civil Lines')
    expect(t.locator('#itinerary')).to_contain_text('10 items')
    t.keyboard.press('Escape')
    other=tab(390)
    for v in [t,other]:
        v.locator('#matches .pick').filter(has_text='Paharganj').locator('.trace').click()
        expect(v.locator('#focus')).to_contain_text('Paharganj')
        v.locator('#focus button').first.click()
        v.locator('#half').click()
        assert v.input_value('#num')=='16'
        v.locator('#full').click()
    t.locator('form .primary').click()
    expect(t.locator('#heading')).to_have_text('My runs')
    other.locator('form .primary').click()
    expect(other.locator('form .alternative').first).to_be_visible()
    other.keyboard.press('Escape')
    t.get_by_text("Manage").click()
    t.get_by_text('Mark picked up').click()
    expect(t.locator('#list')).to_contain_text('In transit')
    t.get_by_text('Manage').click()
    t.locator('summary').click()
    code=t.locator('#qr b').inner_text()
    t.keyboard.press('Escape')
    other.select_option('#role','shelter')
    other.get_by_text('Verify receipt').click()
    other.fill('#accepted','7')
    other.fill('#code',code)
    other.locator('form .primary').click()
    expect(t.locator('#list')).to_contain_text('Redirect needed',timeout=9000)
    expect(t.locator('#list')).to_contain_text('7 Blankets')
    expect(t.locator('#list')).to_contain_text('25 Blankets')
    t.get_by_text("Manage").click()
    t.locator('#returnStock').click()
    t.get_by_text("Confirm return").click()
    expect(t.locator('#list')).not_to_contain_text('Redirect needed')
    t.get_by_text('Impact',exact=True).click()
    with t.expect_download() as download:
        t.get_by_text('Download delivery CSV').click()
    with open(download.value.path(),encoding='utf-8-sig') as f:
        assert list(csv.reader(f))[-1][-2:]==['7','Shelter']
    assert not errors,errors
    print('Maps, filters, planning, conflict recovery, partial receipt, return and CSV passed')
