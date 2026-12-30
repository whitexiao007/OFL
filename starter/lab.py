#!/usr/bin/env python3
"""Build a self-contained virtual flight lab and verify it offline using Python 3.10+."""

import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parent
SKILLS = ROOT / "skills"
for folder in ("audit-virtual-flight", "build-concept-car", "openfoam-jet-floor"):
    sys.path.insert(0, str(SKILLS / folder / "scripts"))

from build import build
from render import render
import run_floor
from slot_case import create


def check(condition, detail):
    if not condition:
        raise ValueError(detail)


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def dump(path, obj):
    path.write_text(
        json.dumps(obj, allow_nan=False, sort_keys=True, indent=2) + "\n",
        encoding="utf-8",
    )


def inventory(folder, exclude=frozenset()):
    files = {}
    for path in sorted(folder.rglob("*")):
        check(not path.is_symlink(), "symlink in evidence tree")
        rel = path.relative_to(folder).as_posix()
        if path.is_file() and rel not in exclude:
            files[rel] = sha(path)
    return files


def check_sources():
    path = ROOT / "SOURCES.sha256"
    seen = set()
    for row in path.read_text(encoding="utf-8").splitlines():
        expected, rel = row.split("  ", 1)
        file = (ROOT / rel).resolve()
        check(
            file.is_relative_to(ROOT) and rel not in seen and sha(file) == expected,
            f"source differs from this edition — {rel}",
        )
        seen.add(rel)
    # A reader may run a standalone skill in its own folder, producing e.g.
    # study/ and scene/. Only the original inputs are subject to this receipt.
    required = {"lab.py", "tools/shell.html", "README.md", "AGENTS.md", "CLAUDE.md"}
    dirs = [ROOT / "tools", ROOT / "tests", ROOT / "docs"]
    for name in ("build-concept-car", "openfoam-jet-floor", "audit-virtual-flight"):
        required.add(f"skills/{name}/SKILL.md")
        dirs.extend(
            SKILLS / name / d for d in ("scripts", "assets", "agents", "references")
        )
    for sub in dirs:
        required.update(
            p.relative_to(ROOT).as_posix()
            for p in sub.rglob("*")
            if p.is_file()
            and "__pycache__" not in p.parts
            and p.suffix != ".pyc"
            and not p.name.startswith(".")
        )
    check(required <= seen, "missing source receipt")
    return sha(path)


def page(folder, flight, model, floor):
    reports = {}
    for name, title, note in (
        (
            "form",
            "Concept car",
            "Original geometry. The ten markers illustrate an assumed layout.",
        ),
        (
            "floor",
            "Jet against a floor",
            floor["source"] + " · A small 2D slot jet. The pressure acts on the floor.",
        ),
        (
            "audit",
            "Roll audit",
            "Two earlier OpenFOAM runs on separate vehicle geometry. There is no road in either flow domain.",
        ),
    ):
        reports[name] = dict(
            title=title,
            caption=note,
            html=(folder / name / "index.html").read_text(encoding="utf-8"),
        )
    payload = json.dumps(reports, ensure_ascii=False, separators=(",", ":")).replace(
        "<", "\\u003c"
    )
    shell = (ROOT / "tools/shell.html").read_text(encoding="utf-8")
    check(shell.count("__STUDIES__") == 1, "invalid viewer template")
    (folder / "index.html").write_text(
        shell.replace("__STUDIES__", payload), encoding="utf-8"
    )


def create_static(out):
    audit = out / "audit"
    audit.mkdir()
    metrics, html = render()
    dump(audit / "result.json", metrics)
    (audit / "index.html").write_text(html, encoding="utf-8")
    model = build(out / "form")
    return metrics, model


def summary(flight, model, floor, mode, source):
    return dict(
        mode=mode,
        sources_sha256=source,
        audit=flight,
        form=model,
        floor=floor,
        conclusion="The prescribed roll lacks upward impulse."
        if flight["prescribed"]["shortfall_Ns"] > 0
        else "Check the prescribed impulse again.",
        limits="Three independent exercises. A mesh, a pressure footprint and an audit use separate inputs.",
    )


def create_run(out, fresh):
    source = check_sources()
    if fresh:
        run_floor.tools()
    check(not out.exists() and not out.is_symlink(), "choose a new --out folder")
    out.mkdir(parents=True)
    flight, model = create_static(out)
    floor = run_floor.run(out / "floor", fresh)
    page(out, flight, model, floor)
    result = summary(flight, model, floor, "solve" if fresh else "reproduce", source)
    dump(out / "result.json", result)
    dump(out / "files.json", inventory(out))
    return result


def verify(out):
    source = check_sources()
    check(out.is_dir() and not out.is_symlink(), "run needs its own output directory")
    files = json.loads((out / "files.json").read_bytes())
    actual = inventory(out, {"files.json"})
    check(files == actual, "run file added, removed or changed")
    saved = json.loads((out / "result.json").read_bytes())
    mode = saved["mode"]
    check(mode in ("reproduce", "solve"), "unknown run mode")
    fresh = mode == "solve"
    spec = run_floor.protocol()
    # Recompute using original inputs and, if applicable, the raw OpenFOAM histories.
    # No solver is invoked by verification. Rebuild only inside a new temporary tree.
    with TemporaryDirectory(prefix="verify-flight-") as tmp:
        work = Path(tmp)
        flight, model = create_static(work)
        root = work / "floor"
        root.mkdir()
        (root / "protocol.json").write_bytes(run_floor.PROTOCOL.read_bytes())
        if fresh:
            for name, nx, dt, speed in spec["cases"]:
                create(root / "raw" / name, nx, dt, speed)
            record = run_floor.read_cases(out / "floor/raw", spec)
        else:
            record = json.loads((run_floor.HERE / "assets/record.json").read_bytes())
        floor, html = run_floor.summarize(record, spec, fresh)
        (root / "record.json").write_text(
            run_floor.encode(record) + "\n", encoding="utf-8"
        )
        (root / "index.html").write_text(html, encoding="utf-8")
        (root / "result.json").write_text(
            json.dumps(floor, indent=2, allow_nan=False) + "\n", encoding="utf-8"
        )
        page(work, flight, model, floor)
        result = summary(flight, model, floor, mode, source)
        dump(work / "result.json", result)
        for rel, digest in inventory(work).items():
            check(files.get(rel) == digest, "recomputation mismatch at " + rel)
        check(fresh or not (out / "floor/raw").exists(), "raw output in saved mode")
        check(result == saved, "summary differs from numerical evidence")
    return result


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("action", choices=("plan", "reproduce", "solve", "verify"))
    ap.add_argument(
        "--out", type=Path, help="new destination for a build, existing run for verify"
    )
    opts = ap.parse_args()
    if opts.action == "plan":
        print(json.dumps(run_floor.protocol(), indent=2))
        return 0
    out = opts.out or Path("runs/fresh" if opts.action == "solve" else "runs/demo")
    try:
        if opts.action == "verify":
            result = verify(out)
            print("Verified from inputs. No solver started during verification.")
        else:
            result = create_run(out, opts.action == "solve")
        a, b = result["audit"]["prescribed"], result["audit"]["released"]
        flow = result["floor"]
        print(
            f"Impulse {a['available_Ns']:.3f} / {a['required_Ns']:.3f} N s "
            f"({100 * a['fraction']:.3f}%). Released roll {b['final_deg']:.5f} deg at {b['last_s']:.4f} s."
        )
        print(
            f"Hull {result['form']['hull_triangles']} triangles. "
            f"Signed volume {result['form']['hull_signed_volume']:.6f} cubic metres."
        )
        print(
            f"{flow['source']}. Mean downward floor force {1e6 * flow['cases']['reference']['mean_N']:.6f} uN."
        )
        for key, change in flow["changes"].items():
            print(
                f"{key}   mean force {100 * change['mean_N']:.3f}%   peak pressure {100 * change['peak_Pa']:.3f}%"
            )
        print(
            f"Floor sensitivity screen {flow['decision']}. See {out / 'result.json'} and {out / 'index.html'}."
        )
        return 0 if flow["decision"] == "PASS" else 3
    except (
        ArithmeticError,
        KeyError,
        TypeError,
        ValueError,
        OSError,
        subprocess.TimeoutExpired,
    ) as error:
        print(f"Stopped. {error}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
