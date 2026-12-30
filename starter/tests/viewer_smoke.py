import os
import json
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

html_path = Path(sys.argv[1]).resolve()
external = []

with sync_playwright() as p:
    browser = p.chromium.launch(
        executable_path=os.environ.get("CHROMIUM"),
        args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
    )
    page = browser.new_page(viewport={"width": 320, "height": 568})

    def guard(route):
        if route.request.url.startswith(("http://", "https://")):
            external.append(route.request.url)
            route.abort()
        else:
            route.continue_()

    page.route("**/*", guard)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(html_path.as_uri(), wait_until="load")

    assert page.locator("h1").text_content() == "Form study"
    assert "Illustrative" in page.locator(".kicker").text_content()
    assert "Z-up" in page.locator(".meta").text_content()
    assert "NOSE" in page.locator("#nose").inner_text()

    model = json.loads(page.locator("#model").text_content())
    assert isinstance(model, dict) and len(model["parts"]) >= 14
    assert model["parts"][0]["name"] == "hull"
    assert model["dims"] == [4.4, 1.9, 1.3]

    for label in (
        "Three-quarter",
        "Underside",
        "Side",
        "Hull only",
        "Gold outlets",
        "Reset",
    ):
        assert page.get_by_role("button", name=label, exact=True).is_visible()

    def count():
        return int(page.locator("#tris").inner_text().split()[0])

    total = sum(len(x["faces"]) for x in model["parts"])
    hull = len(model["parts"][0]["faces"])
    assert count() == total

    for label in ("Underside", "Side", "Three-quarter"):
        b = page.get_by_role("button", name=label, exact=True)
        b.click()
        assert b.get_attribute("aria-pressed") == "true"

    hull_btn = page.get_by_role("button", name="Hull only", exact=True)
    hull_btn.click()
    assert hull_btn.get_attribute("aria-pressed") == "true"
    assert count() == hull
    hull_btn.click()
    assert hull_btn.get_attribute("aria-pressed") == "false"
    assert count() == total

    gold = page.get_by_role("button", name="Gold outlets", exact=True)
    gold.click()
    assert gold.get_attribute("aria-pressed") == "false"
    gold.click()
    assert gold.get_attribute("aria-pressed") == "true"

    for width, height in ((320, 568), (1440, 900)):
        page.set_viewport_size({"width": width, "height": height})
        page.wait_for_timeout(80)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
        for b in page.locator("nav button").all():
            box = b.bounding_box()
            assert box and box["x"] >= -1 and box["y"] >= -1
            assert box["x"] + box["width"] <= width + 1
            assert box["y"] + box["height"] <= height + 1

    webgl = page.evaluate(
        """() => {const c=document.createElement('canvas');return !!(c.getContext('webgl')||c.getContext('experimental-webgl'))}"""
    )
    if webgl:
        assert page.locator("#stage").is_visible()
        assert page.locator("#fallback").is_hidden()
        assert page.evaluate(
            "document.getElementById('stage').getContext('webgl') !== null"
        )
    else:
        assert page.locator("#fallback").is_visible()

    assert not external, f"unexpected network requests: {external}"
    assert not errors, f"page errors: {errors}"
    browser.close()
