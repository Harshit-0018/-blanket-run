"""Exercise judge entry in two profiles and two role tabs, without touching AWS."""
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
import os

url = "http://127.0.0.1:4173/"
photos = Path("demo-screens")
photos.mkdir(exist_ok=True)


def button(page, name):
    return page.get_by_role("button", name=name, exact=True)


def capture(page, name):
    page.evaluate("document.fonts.ready.then(() => true)")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.screenshot(path=photos / f"{name}.png", animations="disabled")


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))
    group = browser.new_context(viewport={"width": 1366, "height": 768})
    desk = group.new_page()
    desk.goto(url)
    expect(button(desk, "Sample drive")).to_have_attribute("aria-pressed", "true")
    capture(desk, "choose")
    button(desk, "Coordinator").click()
    expect(desk.locator("article .card")).to_have_count(4)
    capture(desk, "board")
    first = desk.locator(".workspaceNote strong").inner_text()
    desk.reload()
    expect(desk.locator(".workspaceNote strong")).to_have_text(first)
    dev = group.new_page()
    dev.set_viewport_size({"width": 390, "height": 844})
    dev.goto(url)
    button(dev, "Dev").click()
    expect(dev.locator(".workspaceNote strong")).to_have_text(first)
    capture(dev, "volunteer")
    other = browser.new_page(viewport={"width": 320, "height": 568})
    other.goto(url)
    button(other, "Empty drive").click()
    button(other, "Coordinator").click()
    expect(other.get_by_text("No bundles yet")).to_be_visible()
    assert other.locator(".workspaceNote strong").inner_text() != first
    capture(other, "empty")
    button(desk, "Confirm reroute to Cedar House").click()
    expect(desk.get_by_text("Waiting for Dev", exact=False)).to_be_visible()
    button(dev, "Refresh").click()
    expect(dev.get_by_label("Handover code")).to_have_count(0)
    button(dev, "Acknowledge destination").click()
    desk.get_by_text("Reveal handover code").click()
    dev.get_by_label("Handover code").fill(desk.get_by_test_id("handover").inner_text())
    button(dev, "Mark delivered").click()
    expect(dev.locator('article [data-state="Delivered"]')).to_have_count(2)
    button(desk, "Refresh").click()
    expect(desk.locator('article [data-state="Delivered"]')).to_have_count(2)
    button(desk, "Impact").click()
    expect(desk.get_by_text("35%", exact=True)).to_be_visible()
    capture(desk, "impact")
    button(desk, "Plan").click()
    button(desk, "Simulate 4°C").click()
    desk.get_by_text("Review suggestions", exact=True).click()
    button(desk, "Apply to preview").click()
    expect(desk.locator(".urgency select").last).to_have_value("2")
    expect(other.get_by_text("No bundles yet")).to_be_visible()
    dev.get_by_role("button", name="Switch role, currently Dev").click()
    button(dev, "Start a new drive").click()
    button(dev, "Empty drive").click()
    button(dev, "Mira").click()
    expect(dev.get_by_text("No bundles yet")).to_be_visible()
    expect(desk.locator(".workspaceNote strong")).to_have_text(first)
    browser.close()
    print("Sample, reroute, weather simulation, two-profile and new-drive isolation passed")
