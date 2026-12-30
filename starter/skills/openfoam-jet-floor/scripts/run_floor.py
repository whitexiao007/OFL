"""One small serial OpenFOAM study. Saved mode does no work outside the supplied output."""

import argparse
import hashlib
import json
import math
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import time

from foam_read import extract, require
from slot_case import create

HERE = Path(__file__).resolve().parents[1]
PROTOCOL = HERE / "references/protocol.json"
PIN = "0087c889a5ae28178b5052e7af799693f6f22178d3df7130ad4406a0d208a091"
COMMANDS = [
    ["blockMesh"],
    ["checkMesh"],
    ["icoFoam"],
    ["postProcess", "-func", "writeCellCentres", "-time", "0.36"],
]


def protocol():
    contents = PROTOCOL.read_bytes()
    require(
        hashlib.sha256(contents).hexdigest() == PIN,
        "protocol changed, start a new study",
    )
    return json.loads(contents)


def tools():
    executables = {cmd[0]: shutil.which(cmd[0]) for cmd in COMMANDS}
    missing = [key for key, value in executables.items() if not value]
    require(
        not missing,
        "missing "
        + ", ".join(missing)
        + ". Source the OpenFOAM environment or use saved mode.",
    )
    return {k: str(Path(v).absolute()) for k, v in executables.items()}


def space(folder, spec):
    require(
        shutil.disk_usage(folder).free > spec["resources"]["stop_disk_MiB"] * 2**20,
        "insufficient free space",
    )


def read_cases(raw, spec):
    cases, versions = {}, set()
    for name, *_ in spec["cases"]:
        case = raw / name
        for cmd in COMMANDS:
            log = (case / ("log." + cmd[0])).read_text()
            require(
                log.rstrip().endswith("End") and "FOAM FATAL" not in log,
                "incomplete " + cmd[0] + " log",
            )
        banner = re.search(
            r"^Build\s*:\s*(.*)$", (case / "log.icoFoam").read_text(), re.M
        )
        require(
            banner and "OPENFOAM=1912" in banner[1],
            "requires the v1912 OpenFOAM.com build",
        )
        versions.add(banner[1].strip())
        cases[name], field = extract(case, name, spec)
        if name == "reference":
            display = field
    require(len(versions) == 1, "inconsistent solver versions")
    return dict(
        protocol_sha256=PIN, build=versions.pop(), cases=cases, reference_uv=display
    )


def solve(raw, spec, binaries):
    # No user-provided case dictionaries, shell, task fan-out or external libraries.
    env = dict(
        os.environ,
        OMP_NUM_THREADS="1",
        OPENBLAS_NUM_THREADS="1",
        MKL_NUM_THREADS="1",
        LC_ALL="C",
    )
    deadline = time.monotonic() + spec["resources"]["timeout_s"]
    raw.mkdir()
    for name, nx, dt, speed in spec["cases"]:
        space(raw, spec)
        folder = raw / name
        create(folder, nx, dt, speed)
        print(
            f"{name}   {nx} × {nx // 4} cells   Δt {dt:g} s",
            file=sys.stderr,
            flush=True,
        )
        for command in COMMANDS:
            key = command[0]
            remaining = deadline - time.monotonic()
            require(remaining > 0, "OpenFOAM time limit reached")
            path = folder / ("log." + key)
            with path.open("xb") as stream:
                result = subprocess.run(
                    [binaries[key], *command[1:]],
                    cwd=folder,
                    env=env,
                    stdin=subprocess.DEVNULL,
                    stdout=stream,
                    stderr=subprocess.STDOUT,
                    timeout=remaining,
                )
            require(
                result.returncode == 0,
                f"{key} returned {result.returncode}. Inspect {path}",
            )
            log = path.read_text()
            require(
                "FOAM FATAL" not in log and log.rstrip().endswith("End"),
                "inspect " + str(path),
            )
            if key == "blockMesh":
                require(
                    "OPENFOAM=1912" in log, "This study requires OpenFOAM.com v1912"
                )
            if key == "checkMesh":
                require("Mesh OK." in log, "mesh check failed")
            space(raw, spec)
        extract(folder, name, spec)
    return read_cases(raw, spec)


def encode(data):
    return json.dumps(data, separators=(",", ":"), allow_nan=False, sort_keys=True)


def summarize(record, spec, fresh):
    from score import assess

    require(record["protocol_sha256"] == PIN, "wrong protocol")
    cases = record["cases"]
    metrics = assess(spec, cases)
    ref = cases["reference"]
    nx, nt = ref["nx"], len(ref["frames"])
    dims = spec["dimensions_m"]
    dx = dims["length"] / nx
    frames = []
    require(len(record["reference_uv"]) == nt, "missing reference velocity frames")
    for f, uv in zip(ref["frames"], record["reference_uv"]):
        require(
            len(uv) == ref["cells"]
            and all(len(v) == 2 and all(map(math.isfinite, v)) for v in uv),
            "invalid velocity field",
        )
        require(
            abs(max(math.hypot(*v) for v in uv) - f["max_speed_m_s"]) <= 8e-8,
            "velocity display inconsistent with solver",
        )
        frames.append(
            dict(
                t_s=f["t_s"],
                uv=uv,
                floor_Pa=f["floor_Pa"],
                force_N=math.fsum(f["floor_Pa"]) * dx * dims["span"],
            )
        )
    src = "Fresh OpenFOAM" if fresh else "Archived OpenFOAM"
    field = dict(nx=nx, ny=nx // 4, dx_m=dx, source=src, frames=frames, metrics=metrics)
    template = (HERE / "assets/flow.template.html").read_text(encoding="utf-8")
    require(template.count("__FIELD__") == 1, "missing field marker")
    html = template.replace("__FIELD__", encode(field).replace("<", "\\u003c"))
    report = dict(
        source=src,
        solver_build=record["build"],
        protocol_sha256=PIN,
        evidence_sha256=hashlib.sha256(encode(record).encode()).hexdigest(),
        max_co=max(c["max_co"] for c in cases.values()),
        scope=spec["limits"],
        **metrics,
    )
    return report, html


def run(out, fresh=False):
    spec = protocol()
    out = Path(out).absolute()
    require(not out.exists() and not out.is_symlink(), "choose a new output directory")
    if fresh:
        require(
            re.fullmatch(r"[a-zA-Z0-9_./+-]+", str(out.resolve())),
            "Use a short ASCII path with no spaces for native OpenFOAM",
        )
        binaries = tools()
    out.mkdir(parents=True)
    (out / "protocol.json").write_bytes(PROTOCOL.read_bytes())
    if fresh:
        record = solve(out / "raw", spec, binaries)
    else:
        record = json.loads((HERE / "assets/record.json").read_bytes())
    report, page = summarize(record, spec, fresh)
    (out / "record.json").write_text(encode(record) + "\n", encoding="utf-8")
    (out / "index.html").write_text(page, encoding="utf-8")
    (out / "result.json").write_text(
        json.dumps(report, indent=2, allow_nan=False) + "\n", encoding="utf-8"
    )
    return report


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--out", type=Path)
    mode = ap.add_mutually_exclusive_group()
    mode.add_argument(
        "--solve", action="store_true", help="run the four fixed serial cases"
    )
    mode.add_argument(
        "--plan", action="store_true", help="print the case protocol only"
    )
    opts = ap.parse_args()
    if not opts.out and not opts.plan:
        ap.error("--out is required for a study")
    try:
        result = protocol() if opts.plan else run(opts.out, opts.solve)
        print(json.dumps(result, indent=2, allow_nan=False))
        return 3 if result.get("decision") == "HOLD" else 0
    except (
        ValueError,
        OSError,
        KeyError,
        TypeError,
        ArithmeticError,
        subprocess.TimeoutExpired,
    ) as exc:
        print(f"Study stopped. {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
