"""Exercise the reviewer workspace against a running rules-mode demo with synthetic data."""
import os
import uuid

from playwright.sync_api import sync_playwright, expect

from smoke import BASE, call


def check(page, text):
    page.goto(BASE)
    page.get_by_label("Username").fill("admin")
    page.get_by_label("Password").fill(os.environ["ADMIN_PASSWORD"])
    page.get_by_role("button", name="Sign in").click()
    note = page.locator("article").filter(has_text=text)
    expect(note).to_be_visible()

    # A pending review survives search, a queue change and refresh.
    priority = note.get_by_label("Reviewed priority")
    priority.select_option("urgent")
    page.get_by_role("heading", name="Review queue").click()
    page.keyboard.press("/")
    search = page.get_by_label("Search note text")
    expect(search).to_be_focused()
    search.fill("missing-" + text)
    expect(note).to_have_count(0)
    page.get_by_role("button", name="Clear filters").click()
    expect(priority).to_have_value("urgent")
    page.get_by_role("button", name="reviewed", exact=True).click()
    page.get_by_role("button", name="Open queue").click()
    page.get_by_role("button", name="Refresh").click()
    expect(priority).to_have_value("urgent")
    note.get_by_role("button", name="Reset to suggestion").click()
    expect(priority).to_have_value("routine")

    page.set_viewport_size({"width": 390, "height": 844})
    total = page.get_by_role("button", name="All", exact=False).first
    expect(total).to_have_attribute("aria-pressed", "true")
    assert total.evaluate("el => getComputedStyle(el).backgroundColor !== 'rgba(0, 0, 0, 0)'")
    category = page.get_by_role("combobox", name="Filter by category")
    category.select_option("results")
    expect(note).to_have_count(0)
    category.select_option("records")
    expect(note).to_be_visible()
    priority.select_option("critical")
    note.get_by_role("button", name="Save review").click()
    page.get_by_role("button", name="View history").click()
    page.get_by_label("Corrections only").check()
    expect(note).to_contain_text("Corrected")
    expect(note).to_contain_text("routine · records")
    expect(note.locator("summary")).to_contain_text("critical · records")

    page.get_by_role("button", name="New note").click()
    page.get_by_label("Synthetic note", exact=True).fill("Urgent scheduling " + text[-12:])
    page.keyboard.press("Control+Enter")
    expect(page.get_by_text("Note saved.")).to_be_visible()
    expect(page.get_by_role("heading", name="Review queue")).to_be_visible()
    for width in (320, 390, 768, 1024, 1080, 1440):
        page.set_viewport_size({"width": width, "height": 900})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), width


if __name__ == "__main__":
    token = call("/api/login", "POST", {"username": "admin", "password": os.environ["ADMIN_PASSWORD"]})["token"]
    text = "Routine records filing " + uuid.uuid4().hex
    call("/api/notes", "POST", {"text": text}, token, 201)
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        check(browser.new_page(reduced_motion="reduce"), text)
        browser.close()
    print("PASS workspace filters, review edits, history, shortcuts and narrow layouts")
