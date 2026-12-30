#!/usr/bin/env python3
"""Deterministic public bundle builder for Open Flight Lab."""

import argparse
import base64
import contextlib
import gzip
import hashlib
import io
import json
import shutil
import tempfile
from pathlib import Path, PurePosixPath

ROOT = Path(__file__).resolve().parent
PACKS = ("boot", "car", "lift", "touch", "flight", "outline")
MARKER = "<!--OFL_BUNDLE-->"
CSP = "connect-src 'self'"


def fail(msg):
    raise ValueError(msg)


def check_rel(name):
    if not isinstance(name, str) or not name.strip() or "\\" in name:
        fail(f"unsafe path: {name!r}")
    p = PurePosixPath(name)
    if (
        p.is_absolute()
        or any(s in ("", ".", "..") for s in name.split("/"))
        or p.as_posix() != name
    ):
        fail(f"unsafe or noncanonical path: {name!r}")


def canonical(obj):
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=True)


def prepare(root):
    page = (root / "page.html").read_text(encoding="utf-8")
    if page.count(MARKER) != 1 or page.count(CSP) != 1:
        fail("page.html needs one bundle marker and one self CSP")
    head, head_end = page.find("<head>"), page.find("</head>")
    body, body_end = page.find("<body>"), page.find("</body>")
    marker, csp = page.find(MARKER), page.find(CSP)
    if not (0 <= head < head_end < body < body_end):
        fail("page.html needs an ordered closed head followed by body")
    if not (csp < marker and (head < marker < head_end or body < marker < body_end)):
        fail("bundle marker must follow CSP inside head or body")
    manifest = json.loads((root / "manifest.json").read_text(encoding="utf-8"))
    if not isinstance(manifest, dict) or not manifest:
        fail("manifest must be a nonempty object")
    src = (root / "src").resolve()
    seen = set()
    items = []
    for key in sorted(manifest):
        check_rel(key)
        rec = manifest[key]
        if not isinstance(rec, dict) or set(rec) != {"file", "pack", "mime", "module"}:
            fail(f"bad record schema for {key}")
        check_rel(rec["file"])
        pack = rec["pack"]
        if (
            pack not in PACKS
            or not isinstance(rec["mime"], str)
            or not rec["mime"].strip()
        ):
            fail(f"bad pack or mime for {key}")
        if type(rec["module"]) is not bool or (rec["module"] and pack != "boot"):
            fail(f"non-bool module or script outside boot for {key}")
        path = (src / rec["file"]).resolve()
        if not path.is_relative_to(src) or path in seen:
            fail(f"unsafe or duplicate physical file for {key}")
        seen.add(path)
        if not path.is_file():
            fail(f"missing input file: {rec['file']}")
        raw = path.read_bytes()
        if not raw:
            fail(f"empty input file: {rec['file']}")
        items.append((key, rec, raw))
    if {rec["pack"] for _, rec, _ in items} != set(PACKS):
        fail("all six packs must be present")
    return page, items


def build(out, root=ROOT):
    out, root = Path(out), Path(root)
    if out.exists() and (not out.is_dir() or any(out.iterdir())):
        fail(f"output directory exists and is not empty: {out}")
    page, items = prepare(root)
    chunks = {p: [] for p in PACKS}
    offsets = {p: 0 for p in PACKS}
    assets = {}
    for key, rec, raw in items:
        pack, gz = rec["pack"], gzip.compress(raw, compresslevel=6, mtime=0)
        assets[key] = {
            "module": rec["module"],
            "mime": rec["mime"],
            "sha256": hashlib.sha256(raw).hexdigest(),
            "bytes": len(raw),
            "pack": pack,
            "start": offsets[pack],
            "length": len(gz),
        }
        chunks[pack].append(gz)
        offsets[pack] += len(gz)
    data = {p: b"".join(chunks[p]) for p in sorted(PACKS)}
    digest = hashlib.sha256(
        canonical({p: hashlib.sha256(d).hexdigest() for p, d in data.items()}).encode()
    ).hexdigest()[:16]
    meta = {
        "folder": "ofl-" + digest,
        "sizes": {p: len(d) for p, d in data.items()},
        "assets": assets,
    }
    payload = canonical(meta).replace("<", "\\u003c")
    tag = f'<script id="bundle" type="application/json">{payload}</script>'
    inline = "".join(
        f'<script type="text/plain" id="pack-{p}">{base64.b64encode(data[p]).decode("ascii")}</script>'
        for p in sorted(PACKS)
    )
    site = out / "site"
    (site / meta["folder"]).mkdir(parents=True, exist_ok=False)
    (site / "index.html").write_text(page.replace(MARKER, tag), encoding="utf-8")
    for p in sorted(PACKS):
        (site / meta["folder"] / f"{p}.bin").write_bytes(data[p])
    (out / "open-flight-lab.html").write_text(
        page.replace(CSP, "connect-src 'none'").replace(MARKER, tag + inline),
        encoding="utf-8",
    )
    if (root / "social.jpg").is_file():
        shutil.copyfile(root / "social.jpg", site / "social.jpg")
    print(
        f"{meta['folder']}: {len(assets)} assets, {sum(meta['sizes'].values())} gzip bytes -> {out}"
    )
    return meta


def self_test():
    def expect_fail(fn):
        try:
            fn()
        except ValueError:
            return
        raise AssertionError("expected refusal")

    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)
        roots = []
        for name in ("a", "b"):
            r = tmp / name
            (r / "src").mkdir(parents=True)
            (r / "page.html").write_text(
                f'<html><head><meta http-equiv="Content-Security-Policy" content="{CSP}">{MARKER}</head><body></body></html>'
            )
            man = {}
            for i, p in enumerate(PACKS):
                (r / "src" / f"{p}.js").write_bytes(f"export const v{i} = {i}".encode())
                man[f"{p}/entry.js"] = {
                    "file": f"{p}.js",
                    "pack": p,
                    "mime": "text/javascript",
                    "module": p == "boot",
                }
            (r / "manifest.json").write_text(json.dumps(man))
            roots.append((r, man))
        with contextlib.redirect_stdout(io.StringIO()):
            m1 = build(tmp / "o1", roots[0][0])
            m2 = build(tmp / "o2", roots[1][0])
        assert m1 == m2
        html = (tmp / "o1" / "site" / "index.html").read_text()
        blob = html.split('type="application/json">', 1)[1].split("</script>", 1)[0]
        assert "<" not in blob and list(json.loads(blob)["assets"]) == sorted(
            roots[0][1]
        )
        for p in PACKS:
            assert (
                tmp / "o1" / "site" / m1["folder"] / f"{p}.bin"
            ).stat().st_size == m1["sizes"][p]
        inline = (tmp / "o1" / "open-flight-lab.html").read_text()
        assert (
            CSP not in inline
            and "connect-src 'none'" in inline
            and MARKER not in inline
        )
        assert all(f'id="pack-{p}"' in inline for p in PACKS)
        r, man = roots[0]
        bad = dict(man, **{"../evil": dict(man["boot/entry.js"], file="boot.js")})
        (r / "manifest.json").write_text(json.dumps(bad))
        expect_fail(lambda: build(tmp / "bad1", r))
        dup = dict(man)
        dup["copy.js"] = dict(man["car/entry.js"])
        (r / "manifest.json").write_text(json.dumps(dup))
        expect_fail(lambda: build(tmp / "bad2", r))
        expect_fail(lambda: build(tmp / "o1", r))


def main():
    ap = argparse.ArgumentParser(description="Build Open Flight Lab public bundles.")
    ap.add_argument("--out", type=Path, default=ROOT.parent / "build")
    ap.add_argument("--self-test", action="store_true")
    args = ap.parse_args()
    if args.self_test:
        self_test()
        print("self-test passed")
    else:
        build(args.out)


if __name__ == "__main__":
    main()
