#!/usr/bin/env python3
import math
import os
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

path = Path(sys.argv[1]).resolve()
assert path.is_file(), path
url = path.as_uri()
chromium = os.environ.get("CHROMIUM")

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=chromium, headless=True)
    for width, height in ((320, 568), (1280, 900)):
        page = browser.new_page(
            viewport={"width": width, "height": height},
            has_touch=True,
            device_scale_factor=2,
        )
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.route(
            "**/*",
            lambda route: (
                route.continue_()
                if route.request.url.startswith("file:")
                else route.abort()
            ),
        )
        page.goto(url)
        page.wait_for_selector("#field")
        assert page.locator("h1").inner_text() == "Jet against a floor"
        assert page.locator("#timeLabel").inner_text().endswith(" s")
        initial = page.locator("#timeLabel").inner_text()
        assert page.locator("#play").inner_text() == "Play"

        # Edge case: seek to the first frame, then probe at both domain edges.
        page.locator("#seek").evaluate(
            "el => {el.value = 0; el.dispatchEvent(new Event('input'))}"
        )
        seeked = page.locator("#timeLabel").inner_text()
        assert seeked != initial, (initial, seeked)
        box = page.locator("#field").bounding_box()
        for fx, fy in ((0.02, 0.03), (0.98, 0.97)):
            page.mouse.click(
                box["x"] + box["width"] * fx, box["y"] + box["height"] * fy
            )
            text = page.locator("#probe").inner_text()
            assert "floor pressure at x" in text and "m/s" in text, text
            values = [
                float(token)
                for token in text.split()
                if token.replace(".", "", 1).replace("-", "", 1).isdigit()
            ]
            assert values and all(math.isfinite(v) for v in values), text

        # Touch input and linked playback controls.
        page.touchscreen.tap(
            box["x"] + box["width"] * 0.5, box["y"] + box["height"] * 0.5
        )
        assert "Cell" in page.locator("#probe").inner_text()
        page.locator("#play").click()
        assert page.locator("#play").inner_text() == "Pause"
        page.wait_for_timeout(250)
        page.locator("#play").click()
        assert page.locator("#play").inner_text() == "Play"
        page.locator("#arrows").check()
        page.locator("#arrows").uncheck()
        page.evaluate("window.dispatchEvent(new Event('resize'))")
        page.wait_for_timeout(50)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert page.evaluate("document.querySelector('#field').width > 0")
        assert not errors, errors
        page.close()
    browser.close()
