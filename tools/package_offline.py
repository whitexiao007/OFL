"""Package INPUT.html as open-flight-lab.html in a deterministic ZIP (or --self-test).
Test command: python3 tools/package_offline.py --self-test
Use trusted files on a local filesystem. An existing output is always preserved.
"""

import argparse
import hashlib
import io
import os
import stat
import tempfile
import zipfile
from pathlib import Path

MEMBER = "open-flight-lab.html"
STAMP = (2026, 12, 30, 0, 0, 0)
TAGS = tuple(
    f'<script type="text/plain" id="{tag}">'
    for tag in (
        "pack-boot",
        "pack-car",
        "pack-lift",
        "pack-touch",
        "pack-flight",
        "pack-outline",
    )
)
EXACT_NEEDLES = TAGS + ("connect-src 'none'",)
REPEATABLE_NEEDLES = ("Yipeng Gao", "CC BY-NC-SA 4.0", "Permission is hereby granted")


def build_zip(raw):
    text = raw.decode("utf-8")
    for needle in EXACT_NEEDLES:
        if text.count(needle) != 1:
            raise ValueError(f"expected exactly one occurrence of {needle!r}")
    for needle in REPEATABLE_NEEDLES:
        if text.count(needle) < 1:
            raise ValueError(f"expected at least one occurrence of {needle!r}")
    info = zipfile.ZipInfo(MEMBER, STAMP)
    info.compress_type, info.create_system = zipfile.ZIP_DEFLATED, 3
    info.external_attr = 0o100644 << 16
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
        zf.writestr(info, raw, compress_type=zipfile.ZIP_DEFLATED, compresslevel=6)
    data = buf.getvalue()
    with zipfile.ZipFile(io.BytesIO(data)) as zf:
        if zf.namelist() != [MEMBER] or zf.read(MEMBER) != raw:
            raise ValueError("in-memory ZIP verification failed")
    return data


def package(src, dst):
    if not stat.S_ISREG(Path(src).lstat().st_mode):
        raise ValueError(f"input is not a regular non-symlink file: {src}")
    data = build_zip(Path(src).read_bytes())
    with open(dst, "xb") as fh:
        fh.write(data)
    print(f"{dst}: {len(data)} bytes sha256={hashlib.sha256(data).hexdigest()}")
    return data


def rejects(exc, src, dst):
    try:
        package(src, dst)
    except exc:
        return
    raise AssertionError(f"expected {exc.__name__} for {src}")


def self_test():
    fixture = ("\n".join(EXACT_NEEDLES + REPEATABLE_NEEDLES) + "\n").encode()
    with tempfile.TemporaryDirectory() as td:

        def p(name):
            return Path(td) / name

        p("in.html").write_bytes(fixture)
        da = package(p("in.html"), p("a.zip"))
        db = package(p("in.html"), p("b.zip"))
        assert da == db == p("a.zip").read_bytes() == p("b.zip").read_bytes()
        assert hashlib.sha256(da).digest() == hashlib.sha256(db).digest()
        with zipfile.ZipFile(p("a.zip")) as zf:
            info = zf.getinfo(MEMBER)
            assert zf.namelist() == [MEMBER] and zf.read(MEMBER) == fixture
            assert info.external_attr >> 16 == 0o100644 and info.date_time == STAMP

        repeated = fixture.replace(b"Yipeng Gao", b"Yipeng Gao Yipeng Gao", 1)
        repeated += b"CC BY-NC-SA 4.0 Permission is hereby granted\n"
        p("repeated.html").write_bytes(repeated)
        package(p("repeated.html"), p("repeated.zip"))
        with zipfile.ZipFile(p("repeated.zip")) as zf:
            assert zf.read(MEMBER) == repeated

        p("bad.html").write_bytes(fixture.replace(TAGS[1].encode(), b"", 1))
        p("notice.html").write_bytes(fixture.replace(b"Yipeng Gao", b"", 1))
        rejects(ValueError, p("bad.html"), p("bad.zip"))
        rejects(ValueError, p("notice.html"), p("notice.zip"))
        rejects(FileExistsError, p("in.html"), p("a.zip"))
        os.symlink(p("in.html"), p("link.html"))
        rejects(ValueError, p("link.html"), p("link.zip"))
        rejects(ValueError, Path(td), p("dir.zip"))
        assert not p("bad.zip").exists() and not p("notice.zip").exists()
        assert p("a.zip").read_bytes() == da
        with zipfile.ZipFile(p("a.zip")) as zf:
            assert zf.read(MEMBER) == fixture
    print("self-test ok")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--self-test", action="store_true")
    ap.add_argument("paths", nargs="*", type=Path)
    a = ap.parse_args()
    if a.self_test and not a.paths:
        self_test()
    elif not a.self_test and len(a.paths) == 2:
        package(*a.paths)
    else:
        ap.error("expected INPUT.html OUTPUT.zip, or --self-test alone")


if __name__ == "__main__":
    main()
