"""Run against a fresh disposable server on port 3001."""
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path="/usr/bin/chromium", args=["--no-sandbox"])
    def view(role):
        t = browser.new_page(viewport={"width":390,"height":844})
        t.set_default_timeout(8000)
        t.goto("http://localhost:3001", wait_until="domcontentloaded")
        t.locator("#role").select_option(role)
        assert t.evaluate("document.body.scrollWidth") == 390
        return t

    driver = view("volunteer")
    driver.get_by_text("Plan two deliveries").click()
    expect(driver.locator("#itinerary")).to_contain_text("km by road")
    driver.keyboard.press("Escape")
    driver.locator("#list .pick button").first.click()
    expect(driver.locator("form")).to_contain_text("km by road")
    driver.locator("#num").fill("5")
    driver.get_by_text("Confirm pickup").click()
    driver.get_by_text("Manage").click()
    assert not driver.locator("#redirect").count()
    driver.get_by_text("Mark picked up").click()
    expect(driver.locator("#list")).to_contain_text("In transit")
    shelter = view("shelter")
    if not shelter.get_by_text("Decline load").count():
        shelter.locator("#location").select_option("5")
    shelter.get_by_text("Decline load").click()
    shelter.get_by_text("Confirm decline").click()
    expect(driver.locator("#list")).to_contain_text("Redirect needed",timeout=8000)
    driver.get_by_text("Manage").click()
    assert not driver.locator("form .primary").count()
    driver.locator("#redirect").click()
    expect(driver.locator("#list")).to_contain_text("In transit")
    driver.get_by_text("Manage").click()
    driver.get_by_text("Mark delivered").click()
    expect(driver.locator("#list")).to_contain_text("Delivered")
    hub = view("hub")
    hub.get_by_text("Update stock").click()
    expect(hub.locator("#place")).to_be_disabled()
    hub.locator("#num").fill("77")
    hub.get_by_text("Save changes").click()
    expect(hub.locator(".facility")).to_contain_text("77")
    print("Volunteer, shelter, hub and road estimates passed")
