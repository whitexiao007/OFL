#!/usr/bin/env python3
"""Package the verified starter and its two standalone examples."""

import io
import hashlib
import re
import tempfile
import zipfile
from pathlib import Path, PurePosixPath

REQUIRED = {
    "README.md",
    "SOURCES.sha256",
    "AGENTS.md",
    "CLAUDE.md",
    "CC-BY-4.0.txt",
    "LICENSE",
    "lab.py",
    "index.html",
    "examples/codex.html",
    "examples/claude.html",
    "skills/audit-virtual-flight/SKILL.md",
    "skills/openfoam-jet-floor/SKILL.md",
    "skills/build-concept-car/SKILL.md",
}
ALLOWED_HIDDEN = {".gitignore", ".agents", ".claude"}
FORBIDDEN = {"runs", "__pycache__", ".git", ".env"}
STAMP = (2026, 12, 30, 0, 0, 0)


def check_name(name):
    if not name or ":" in name or name.startswith(("/", "\\")) or "\\" in name:
        raise ValueError(f"unsafe path: {name!r}")
    parts = name.split("/")
    if PurePosixPath(name).is_absolute() or any(p in ("", ".", "..") for p in parts):
        raise ValueError(f"unsafe path: {name!r}")
    for p in parts:
        if (
            p in FORBIDDEN
            or p.startswith(".env")
            or (p.startswith(".") and p not in ALLOWED_HIDDEN)
        ):
            raise ValueError(f"forbidden path: {name!r}")


def read_inputs(root):
    if root.is_symlink() or not root.is_dir():
        raise ValueError("starter must be a real directory")
    sums_path = root / "SHA256SUMS"
    if sums_path.is_symlink() or not sums_path.is_file():
        raise ValueError("missing SHA256SUMS")
    raw = sums_path.read_bytes()
    text = raw.decode("utf-8")
    if "\r" in text:
        raise ValueError("CRLF is not allowed")
    entries, folded = {}, set()
    for line in text.splitlines():
        m = re.fullmatch(r"([0-9a-f]{64})  (.+)", line)
        if not m:
            raise ValueError(f"bad SUMS line: {line!r}")
        digest, name = m.groups()
        check_name(name)
        if name.casefold() == "sha256sums" or name.casefold() in folded:
            raise ValueError(f"duplicate or reserved path: {name!r}")
        folded.add(name.casefold())
        entries[name] = digest
    if not REQUIRED <= entries.keys():
        raise ValueError(
            f"missing required entries: {sorted(REQUIRED - entries.keys())}"
        )
    payloads = {}
    for name, digest in sorted(entries.items()):
        cur = root
        for part in name.split("/"):
            cur = cur / part
            if cur.is_symlink():
                raise ValueError(f"symlink rejected: {name}")
        if not cur.is_file():
            raise ValueError(f"not a regular file: {name}")
        data = cur.read_bytes()
        if hashlib.sha256(data).hexdigest() != digest:
            raise ValueError(f"hash mismatch: {name}")
        payloads[name] = data
    payloads["SHA256SUMS"] = raw
    return payloads


def package(root: Path, out: Path):
    root, out = Path(root), Path(out)
    payloads = read_inputs(root)
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        for name in sorted(payloads):
            info = zipfile.ZipInfo(f"flight-lab/{name}", STAMP)
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            zf.writestr(
                info,
                payloads[name],
                compress_type=zipfile.ZIP_DEFLATED,
                compresslevel=9,
            )
    data = buffer.getvalue()
    out.parent.mkdir(parents=True, exist_ok=True)
    with out.open("xb") as fp:
        fp.write(data)
    return hashlib.sha256(data).hexdigest(), len(data), len(payloads)


def existing_destination_test(src, base):
    kept = Path(base) / "kept.zip"
    contents = b"pre-existing sentinel contents\n"
    kept.parent.mkdir(parents=True, exist_ok=True)
    with kept.open("xb") as fp:
        fp.write(contents)
    try:
        package(src, kept)
    except FileExistsError:
        pass
    else:
        raise AssertionError("package overwrote or accepted an existing destination")
    assert kept.read_bytes() == contents


def self_test():
    with tempfile.TemporaryDirectory() as tmp:
        base = Path(tmp)
        src = base / "starter"
        files = {name: f"content of {name}\n".encode() for name in REQUIRED}
        files[".gitignore"] = b"runs/\n"
        for name, data in files.items():
            p = src / name
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_bytes(data)
        (src / "runs").mkdir()
        (src / "runs" / "secret.txt").write_text("local only")
        (src / "__pycache__").mkdir()
        (src / "__pycache__" / "x.pyc").write_bytes(b"junk")
        (src / ".env").write_text("TOKEN=secret")
        sums = src / "SHA256SUMS"
        good_sums = "".join(
            f"{hashlib.sha256(files[n]).hexdigest()}  {n}\n" for n in sorted(files)
        )
        sums.write_text(good_sums)
        a, b = base / "a.zip", base / "nested" / "b.zip"
        package(src, a)
        package(src, b)
        if a.read_bytes() != b.read_bytes():
            raise AssertionError("archives differ")
        existing_destination_test(src, base)
        with zipfile.ZipFile(a) as zf:
            expected = [
                f"flight-lab/{n}" for n in sorted(files.keys() | {"SHA256SUMS"})
            ]
            if zf.namelist() != expected:
                raise AssertionError("leakage or wrong member set")
            if any(
                (i.external_attr >> 16) & 0o777 != 0o644 or i.date_time != STAMP
                for i in zf.infolist()
            ):
                raise AssertionError("bad metadata")

        def rejected():
            target = base / f"bad-{len(list(base.glob('bad-*.zip')))}.zip"
            try:
                package(src, target)
            except ValueError:
                if target.exists():
                    raise AssertionError("failed output left behind")
                return
            raise AssertionError("unsafe or corrupt input accepted")

        (src / "README.md").write_bytes(b"tampered")
        rejected()
        (src / "README.md").write_bytes(files["README.md"])
        sums.write_text(good_sums + f"{hashlib.sha256(b'x').hexdigest()}  README.MD\n")
        rejected()
        sums.write_text(good_sums + f"{hashlib.sha256(b'x').hexdigest()}  ../outside\n")
        rejected()
        sums.write_text(good_sums)
        package(src, base / "restored.zip")
    print("self-test ok")


def main():
    import argparse

    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path)
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args()
    if args.self_test:
        if args.out:
            parser.error("--out cannot be combined with --self-test")
        self_test()
        return
    if not args.out:
        parser.error("--out is required")
    root = Path(__file__).resolve().parent.parent / "starter"
    digest, size, count = package(root, args.out)
    print(f"sha256={digest} size={size} count={count} out={args.out}")


if __name__ == "__main__":
    main()
