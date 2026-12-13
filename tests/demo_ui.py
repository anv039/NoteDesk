"""Capture actual screenshots of the running app for the submission README."""
import os,uuid
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
with sync_playwright() as p:
    browser=p.chromium.launch()
    page=browser.new_page(viewport={"width":1080,"height":1000})
    page.goto(os.environ.get("APP_URL","http://127.0.0.1:8080"))
    page.get_by_label("Username").fill("admin")
    page.get_by_label("Password").fill(os.environ["ADMIN_PASSWORD"])
    page.get_by_role("button",name="Sign in").click()
    text="Urgent administrative priority. Scheduling needs to move fictional booking "+uuid.uuid4().hex[:8]+"."
    page.get_by_label("Synthetic note",exact=True).fill(text)
    page.get_by_role("button",name="Submit note").click()
    card=page.locator("article").filter(has_text=text).last
    expect(card).to_be_visible()
    out=Path("docs");out.mkdir(exist_ok=True)
    page.screenshot(path=str(out/"open-queue.png"),full_page=True)
    card.get_by_label("Reviewed priority").select_option("routine")
    card.get_by_label("Reviewed category").select_option("scheduling")
    card.get_by_role("button",name="Save review").click()
    expect(card).to_have_count(0)
    page.get_by_role("button",name="reviewed",exact=True).click()
    done=page.locator("article").filter(has_text=text).last
    done.locator("summary").click()
    expect(done.get_by_text("reviewed by admin",exact=False)).to_be_visible()
    page.screenshot(path=str(out/"reviewed.png"),full_page=True)
    browser.close()
