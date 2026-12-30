# tests/viewer_qa.py — run: python tests/viewer_qa.py index.html  (CHROMIUM=/path/to/chrome optional)
import math, os, re, sys
from pathlib import Path
from playwright.sync_api import sync_playwright

url = Path(sys.argv[1]).resolve().as_uri()
errors, external = [], []
num = lambda s: float(re.search(r"[-+]?\d*\.?\d+", str(s)).group(0))

with sync_playwright() as p:
    kw = {"args": ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"]}
    if os.environ.get("CHROMIUM"):
        kw["executable_path"] = os.environ["CHROMIUM"]
    browser = p.chromium.launch(**kw)
    ctx = browser.new_context(offline=True, viewport={"width": 1400, "height": 880})
    page = ctx.new_page()
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on(
        "request",
        lambda r: (
            external.append(r.url) if r.url.startswith(("http:", "https:")) else None
        ),
    )
    page.route(re.compile(r"https?://"), lambda r: r.abort())
    page.goto(url)
    page.wait_for_selector("iframe")

    def open_panel(btn, prev=None):
        page.click(btn)
        frame = page.locator("iframe").element_handle().content_frame()
        frame.wait_for_selector(
            {"#form": "#stage", "#floor": "#timeLabel", "#audit": "#clock"}[btn],
            timeout=7000,
        )
        return frame

    def no_hscroll(f):
        for doc in (
            page.evaluate(
                "()=>[document.documentElement.scrollWidth,document.documentElement.clientWidth]"
            ),
            f.evaluate(
                "()=>[document.documentElement.scrollWidth,document.documentElement.clientWidth]"
            ),
        ):
            assert doc[0] <= doc[1] + 1, doc

    cur = page.frames[-1]
    for w, h in ((320, 568), (390, 844), (844, 390), (1400, 880)):
        page.set_viewport_size({"width": w, "height": h})
        for btn in ("#form", "#floor", "#audit"):
            cur = open_panel(btn, cur)
            no_hscroll(cur)

    page.set_viewport_size({"width": 390, "height": 844})
    cur = open_panel("#form", cur)
    cur.wait_for_selector("#stage")
    shot = lambda: cur.locator("#stage").screenshot()
    ev = lambda typ, pid, x, y: cur.evaluate(
        "([t,i,x,y])=>{const c=document.getElementById('stage');"
        "c.dispatchEvent(new PointerEvent(t,{bubbles:true,cancelable:true,pointerId:i,clientX:x,clientY:y,pointerType:'touch'}))}",
        [typ, pid, x, y],
    )
    s0 = shot()
    for a in [
        ("pointerdown", 11, 120, 300),
        ("pointerdown", 12, 200, 300),
        ("pointermove", 11, 80, 300),
        ("pointermove", 12, 240, 300),
    ]:
        ev(*a)
    s1 = shot()
    assert s1 != s0, "pinch produced no visual change"
    ev("pointerup", 12, 240, 300)
    ev(
        "pointermove", 11, 150, 320
    )  # remaining finger keeps orbiting, no jump/null-last
    s2 = shot()
    assert s2 != s1, "post-lift orbit produced no visual change"
    ev("pointerup", 11, 150, 320)
    # Edge cases: zero-distance pinch, synthetic capture, lost capture/cancel.
    for a in [
        ("pointerdown", 21, 200, 300),
        ("pointerdown", 22, 200, 300),
        ("pointermove", 22, 260, 320),
        ("lostpointercapture", 22, 260, 320),
        ("pointermove", 21, 210, 305),
        ("pointercancel", 21, 210, 305),
        ("pointermove", 99, 400, 400),
    ]:
        ev(*a)

    cur = open_panel("#floor", cur)
    cur.wait_for_selector("#seek")
    read = lambda sel: cur.evaluate(
        "s=>{const e=document.querySelector(s);return e.value!==undefined&&e.value!==''?e.value:e.textContent}",
        sel,
    )
    assert math.isclose(num(read("#timeLabel")), 0.360, abs_tol=1e-6)
    assert cur.inner_text("#windowForce").startswith("1.637")
    assert "0.813%" in cur.inner_text("#gridTest") and "0.258%" in cur.inner_text(
        "#timeTest"
    )
    cur.click("#field")
    assert "m/s" in cur.inner_text("#probe") and "NaN" not in cur.inner_text("#probe")
    assert (
        float(re.search(r"speed ([0-9.]+) m/s", cur.inner_text("#probe")).group(1)) > 0
    )
    cur.evaluate(
        "()=>{const e=document.getElementById('seek');e.value='0';e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))}"
    )
    assert math.isclose(num(read("#timeLabel")), 0.030, abs_tol=1e-6)
    no_hscroll(cur)

    cur = open_panel("#audit", cur)
    cur.wait_for_selector("#clock")
    assert math.isclose(num(read("#clock")), 3.1200, abs_tol=1e-4)
    cur.locator("#assumedMass").evaluate(
        "(el)=>{el.value=900;el.dispatchEvent(new Event('input'))}"
    )
    assert "101.59%" in cur.inner_text("#counter")
    assert "14.26" in cur.inner_text("#ra")
    cur.click("#restoreMass")
    assert "50.79%" in cur.inner_text("#counter")
    cur.click("#return")
    assert math.isclose(num(read("#clock")), 0.8644, abs_tol=1e-4)
    assert "11.407°" in cur.inner_text("#labx-angle")
    assert "0.8644" in cur.inner_text("#labx-scope")
    cur.locator("#labx-range").evaluate(
        "(el)=>{el.value=100;el.dispatchEvent(new Event('input'))}"
    )
    assert "14.259°" in cur.inner_text("#labx-angle")
    for kind, text in (("early", "+0.75 m"), ("late", "−0.75 m"), ("steady", "0.00 m")):
        cur.locator("[data-labx-kind=" + kind + "]").click()
        result = cur.inner_text("#labx-result")
        assert text in result and "0.00 m/s" in result, result
    assert math.isclose(num(read("#clock")), 0.8644, abs_tol=1e-4)
    assert "14.26" in cur.inner_text("#ra")
    no_hscroll(cur)

    assert not errors, errors
    assert not external, external
    browser.close()
