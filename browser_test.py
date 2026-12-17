"""Run against a fresh local drive with npm start and Python Playwright."""
from playwright.sync_api import sync_playwright
import os
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))
    def login(code, width):
        p = browser.new_page(viewport={"width":width,"height":900})
        p.set_default_timeout(3500)
        p.goto("http://127.0.0.1:4173")
        p.get_by_label("Drive code").fill(code)
        p.get_by_text("Open board").click()
        p.get_by_text("Bundles",exact=True).wait_for()
        assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
        return p
    c = login("desk",1280)
    c.get_by_text("New bundle").click()
    c.get_by_label("Collection point").fill("Library steps")
    c.locator('[name=qty]').fill("12")
    c.get_by_text("List bundle").click()
    c.get_by_text("Library steps",exact=False).first.wait_for()
    a,b = login("mira",375),login("dev",1280)
    a.get_by_text("Claim pickup").first.click()
    a.get_by_text("Confirm pickup").first.wait_for()
    b.get_by_text("Claim pickup").first.click()
    b.get_by_text("Already claimed",exact=False).wait_for()
    a.reload()
    a.get_by_text("Confirm pickup").first.click()
    a.get_by_text("Mark delivered").first.click()
    a.get_by_text("Board updated.").wait_for()
    c.get_by_label("Refresh").click()
    c.locator("article span").filter(has_text="Delivered").first.wait_for()
    assert c.evaluate("document.documentElement.scrollWidth <= innerWidth")
    print("Desktop and mobile workflow passed")
    browser.close()
