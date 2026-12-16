"""Check translated content, timer, and actual Leaflet path dimensions."""
from playwright.sync_api import sync_playwright, expect
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path="/usr/bin/chromium",args=["--no-sandbox"])
    t=browser.new_page(viewport={"width":360,"height":800})
    t.add_init_script("localStorage.language='hi'")
    t.goto("http://localhost:3001",wait_until="domcontentloaded")
    expect(t.locator("#heading")).to_have_text("राहत का अवलोकन")
    assert t.evaluate("document.documentElement.scrollWidth")==360
    t.locator("#dispatch button").click()
    expect(t.locator("#journey .numbered").first).to_be_visible()
    assert t.locator("#journey .leaflet-overlay-pane svg").first.bounding_box()["width"]>200
    t.keyboard.press("Escape")
    t.locator("#matches button").first.click()
    expect(t.locator("form")).to_contain_text("30 मिनट")
    t.locator("form .primary").click()
    expect(t.locator("#list .deadline").first).to_contain_text("मिनट शेष")
    print("Mobile route, Hindi claim and timer passed")
