#!/usr/bin/env python3
"""Offline checker for an Open Flight Lab static build; --self-test runs purely in memory."""

import base64
import copy
import gzip
import hashlib
import json
import re
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
PACKS = ("boot", "car", "flight", "lift", "touch", "outline")
BUNDLE_RE = re.compile(
    r'<script id="bundle" type="application/json">(\{.*?\})</script>', re.S
)


def one(text, pattern, label):
    hits = pattern.findall(text)
    if len(hits) != 1:
        raise ValueError(f"{label}: expected 1 occurrence, found {len(hits)}")
    return hits[0]


def verify(bundle, portable, hosted, manifest, sources):
    folder = bundle.get("folder", "")
    if not isinstance(folder, str) or not re.fullmatch(r"ofl-[0-9a-f]{16}", folder):
        raise ValueError(f"invalid folder {folder!r}")
    sizes, assets = bundle.get("sizes", {}), bundle.get("assets", {})
    if set(sizes) != set(PACKS):
        raise ValueError("sizes must name exactly the six packs")
    if set(assets) != set(manifest):
        raise ValueError("bundle asset membership differs from manifest")
    for name, meta in assets.items():
        pack = meta.get("pack")
        if pack not in PACKS:
            raise ValueError(f"{name}: unknown pack")
        if any(type(meta.get(k)) is not int for k in ("start", "length", "bytes")):
            raise ValueError(f"{name}: non-integer metadata")
        start, length = meta["start"], meta["length"]
        if (
            start < 0
            or length <= 0
            or meta["bytes"] <= 0
            or start + length > sizes[pack]
        ):
            raise ValueError(f"{name}: invalid range")
        if type(meta.get("module")) is not bool:
            raise ValueError(f"{name}: module must be bool")
    for pack in PACKS:
        if type(sizes[pack]) is not int or sizes[pack] < 0:
            raise ValueError(f"bad size for {pack}")
        data = hosted[pack]
        if portable[pack] != data or len(data) != sizes[pack]:
            raise ValueError(f"{pack}: portable/hosted bytes or size mismatch")
        items = sorted(
            ((k, v) for k, v in assets.items() if v.get("pack") == pack),
            key=lambda kv: kv[1]["start"],
        )
        pos = 0
        for name, meta in items:
            start, length = meta["start"], meta["length"]
            if start != pos or type(length) is not int or length <= 0:
                raise ValueError(f"{name}: gap, overlap, or bad length in {pack}")
            raw = gzip.decompress(data[start : start + length])
            if (
                len(raw) != meta["bytes"]
                or hashlib.sha256(raw).hexdigest() != meta["sha256"]
            ):
                raise ValueError(f"{name}: byte count or sha256 mismatch")
            m = manifest[name]
            if (
                meta.get("pack") != m["pack"]
                or meta.get("mime") != m["mime"]
                or meta.get("module") != m["module"]
            ):
                raise ValueError(f"{name}: pack/mime/module differs from manifest")
            if raw != sources[name]:
                raise ValueError(f"{name}: content differs from app/src file")
            pos = start + length
        if pos != len(data):
            raise ValueError(f"{pack}: unaccounted trailing bytes in pack")


def synthetic():
    sources = {
        "web/a.mjs": b"export const a = 1;\n",
        "web/b.mjs": b"export const b = 2;\n",
    }
    manifest = {
        k: {"file": k, "pack": "boot", "mime": "text/javascript", "module": True}
        for k in sources
    }
    blob, assets, pos = b"", {}, 0
    for name, raw in sources.items():
        gz = gzip.compress(raw, mtime=0)
        assets[name] = {
            "sha256": hashlib.sha256(raw).hexdigest(),
            "bytes": len(raw),
            "pack": "boot",
            "start": pos,
            "length": len(gz),
            "module": True,
            "mime": "text/javascript",
        }
        blob, pos = blob + gz, pos + len(gz)
    hosted = {p: (blob if p == "boot" else b"") for p in PACKS}
    bundle = {
        "folder": "ofl-0123456789abcdef",
        "sizes": {p: len(b) for p, b in hosted.items()},
        "assets": assets,
    }
    return bundle, dict(hosted), hosted, manifest, sources


def self_test():
    bundle, portable, hosted, manifest, sources = synthetic()
    verify(bundle, portable, hosted, manifest, sources)
    broken = bytearray(hosted["boot"])
    broken[10] ^= 0xFF  # corrupt first deflate header byte of the gzip member
    bad_host, bad_port = (
        dict(hosted, boot=bytes(broken)),
        dict(portable, boot=bytes(broken)),
    )
    gap = copy.deepcopy(bundle)
    second = sorted(gap["assets"], key=lambda k: gap["assets"][k]["start"])[1]
    gap["assets"][second]["start"] += 1
    for label, b, p, h in [
        ("corrupt payload", bundle, bad_port, bad_host),
        ("gap", gap, portable, hosted),
    ]:
        try:
            verify(b, p, h, manifest, sources)
        except Exception:
            continue
        raise RuntimeError(f"self-test failed: {label} was accepted")
    print("self-test OK: valid accepted, corrupt payload and gap rejected")
    return 0


def main(argv):
    if "--self-test" in argv:
        return self_test()
    build = Path(argv[0]) if argv else REPO / "build"
    try:
        index = (build / "site/index.html").read_text(encoding="utf-8")
        port_html = (build / "open-flight-lab.html").read_text(encoding="utf-8")
        s1, s2 = (
            one(index, BUNDLE_RE, "site bundle"),
            one(port_html, BUNDLE_RE, "portable bundle"),
        )
        bundle = json.loads(s1)
        if json.loads(s2) != bundle:
            raise ValueError("site and portable JSON bundles differ")
        folder = bundle.get("folder", "")
        if not isinstance(folder, str) or not re.fullmatch(r"ofl-[0-9a-f]{16}", folder):
            raise ValueError("invalid folder")
        site_root = (build / "site").resolve()
        for p in PACKS:
            pack_path = (site_root / folder / f"{p}.bin").resolve()
            if not pack_path.is_relative_to(site_root):
                raise ValueError("pack path escapes site")
        portable, hosted = {}, {}
        for p in PACKS:
            tag = re.compile(
                rf'<script type="text/plain" id="pack-{p}">(.*?)</script>', re.S
            )
            b64 = one(port_html, tag, f"pack-{p}")
            portable[p] = base64.b64decode("".join(b64.split()), validate=True)
            hosted[p] = (build / "site" / bundle["folder"] / f"{p}.bin").read_bytes()
        manifest = json.loads((REPO / "app/manifest.json").read_text(encoding="utf-8"))
        src_root, sources = (REPO / "app/src").resolve(), {}
        for name, m in manifest.items():
            path = (src_root / m["file"]).resolve()
            if not path.is_relative_to(src_root):
                raise ValueError(f"{name}: source path escapes app/src")
            sources[name] = path.read_bytes()
        verify(bundle, portable, hosted, manifest, sources)
    except Exception as exc:
        print(f"check_app: FAIL: {exc}", file=sys.stderr)
        return 1
    print(f"check_app: OK ({len(bundle['assets'])} assets)")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv[1:]))
    except Exception as exc:
        print(f"check_app: ERROR: {exc}", file=sys.stderr)
        sys.exit(1)
