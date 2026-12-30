"""Check CPU-only projection, controls and reset in offline Chromium."""

import json
import os
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

# Counts opaque pixels and hashes their colors + pixel positions (catches small rim changes).
STATS = r"""() => {
  const c = document.getElementById('soft');
  if (!c || !c.width || !c.height) return {n: 0, sig: 0};
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let n = 0, h = 2166136261;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3]) {
    n++;
    h ^= (i >> 2) & 255; h = Math.imul(h, 16777619);
    h ^= d[i] ^ (d[i + 1] << 8) ^ (d[i + 2] << 16); h = Math.imul(h, 16777619);
  }
  return {n, sig: h >>> 0};
}"""


def stats(page):
    return page.evaluate(STATS)


def wait_change(page, prev, want_same=False):
    # Polls the actual canvas pixels on rAF; no fixed sleeps / timing races.
    cmp = "s.sig===prev.sig" if want_same else "(s.sig!==prev.sig||s.n!==prev.n)"
    page.wait_for_function(
        "prev => { const s = (" + STATS + ")(); return s.n > 0 && " + cmp + "; }",
        arg=prev,
        timeout=8000,
    )
    return stats(page)


def settle(page):
    page.evaluate(
        "() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))"
    )


def check_no_overflow(page, w, h, label):
    m = page.evaluate("""() => {
      const de = document.documentElement, b = document.body;
      const r = document.querySelector('.controls').getBoundingClientRect();
      return {sw: Math.max(de.scrollWidth, b.scrollWidth),
              sh: Math.max(de.scrollHeight, b.scrollHeight),
              iw: innerWidth, ih: innerHeight,
              l: r.left, rr: r.right, t: r.top, bt: r.bottom};
    }""")
    assert m["sw"] <= w and m["sh"] <= h and m["iw"] == w and m["ih"] == h, (
        f"{label}: overflow {m}"
    )
    assert (
        m["l"] >= -0.5 and m["rr"] <= w + 0.5 and m["t"] >= -0.5 and m["bt"] <= h + 0.5
    ), f"{label}: controls outside viewport {m}"


def main():
    if len(sys.argv) != 2:
        sys.exit("usage: python tests/software_qa.py path/to/rendered-model.html")
    uri = Path(sys.argv[1]).expanduser().resolve().as_uri()
    errors, external = [], []

    with sync_playwright() as p:
        browser = p.chromium.launch(
            executable_path=os.environ.get("CHROMIUM") or None,
            args=["--disable-webgl"],
        )
        ctx = browser.new_context(
            viewport={"width": 1100, "height": 760}, device_scale_factor=1, offline=True
        )
        ctx.route("http://**/*", lambda r: r.abort())
        ctx.route("https://**/*", lambda r: r.abort())
        page = ctx.new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on(
            "request",
            lambda r: (
                external.append(r.url)
                if r.url.startswith(("http://", "https://"))
                else None
            ),
        )

        page.goto(uri, wait_until="load")
        page.wait_for_selector("#soft", state="attached")
        page.wait_for_function(
            "(" + STATS + ")().n > 0", timeout=8000
        )  # initial pixels nonzero
        settle(page)
        base = stats(page)
        assert base["n"] > 0, "software preview rendered no opaque pixels"

        # #stage (even at opacity 0) must remain the pointer-event target above fallback.
        hit = page.evaluate(
            "document.elementFromPoint(innerWidth/2, innerHeight/2)?.id"
        )
        assert hit == "stage", f"#stage is not the event target at center (got {hit!r})"

        # Hull only changes pixels and restores cleanly.
        page.click("#hull")
        hull = wait_change(page, base)
        assert page.get_attribute("#hull", "aria-pressed") == "true" and hull["n"] > 0
        page.click("#hull")
        wait_change(page, base, want_same=True)

        # Underside preset changes pixels.
        page.click('[data-view="under"]')
        under = wait_change(page, base)
        assert (
            under["n"] > 0
            and page.get_attribute('[data-view="under"]', "aria-pressed") == "true"
        )
        page.click(
            "#reset"
        )  # Reset restores three-quarter camera from a non-baseline view.
        wait_change(page, base, want_same=True)

        # Gold toggle (tested with full model + three-quarter camera visible).
        page.click("#gold")
        gold_off = wait_change(page, base)
        assert (
            gold_off["n"] > 0 and page.get_attribute("#gold", "aria-pressed") == "false"
        )
        page.click("#gold")
        wait_change(page, base, want_same=True)

        # Orbit via pointer drag on #stage, then Reset restores exact baseline pixels.
        page.mouse.move(550, 360)
        page.mouse.down()
        page.mouse.move(720, 410, steps=10)
        page.mouse.up()
        wait_change(page, base)
        page.click("#reset")
        wait_change(page, base, want_same=True)
        assert page.get_attribute('[data-view="three"]', "aria-pressed") == "true"

        # Edge case: narrow 320x568 viewport, normal AND underside (steep negative elevation),
        # plus gold-off overlay state; verify pixels stay nonzero and nothing overflows.
        page.set_viewport_size({"width": 320, "height": 568})
        settle(page)
        page.wait_for_function("(" + STATS + ")().n > 0", timeout=8000)
        check_no_overflow(page, 320, 568, "320x568 three-quarter")
        small = stats(page)
        assert small["n"] > 0
        page.click('[data-view="under"]')
        small_under = wait_change(page, small)
        assert small_under["n"] > 0
        check_no_overflow(page, 320, 568, "320x568 underside")
        page.click("#gold")
        wait_change(page, small_under)
        check_no_overflow(page, 320, 568, "320x568 gold off")

        assert not errors, f"page errors: {errors}"
        assert not external, f"external network requests attempted: {external}"
        browser.close()

    print(
        json.dumps({"ok": True, "base_pixels": base["n"], "mobile_pixels": small["n"]})
    )


if __name__ == "__main__":
    main()
