"""Usage: python check_flight.py [FOLDER] | --budget PATH [--mass M] [--gravity G] | --self-test"""

import argparse
import csv
import json
import math
import sys
import tempfile
from pathlib import Path

HEADER = ["t", "h", "v", "angle", "omega", "left", "right", "up", "moment"]


def read(path) -> list[dict[str, float]]:
    with open(path, newline="", encoding="utf-8") as f:
        r = csv.reader(f)
        if next(r, None) != HEADER:
            raise ValueError("bad CSV header")
        rows = []
        for n, fields in enumerate(r, 2):
            if len(fields) != len(HEADER):
                raise ValueError(f"bad column count on line {n}")
            try:
                vals = [float(x) for x in fields]
            except ValueError:
                raise ValueError(f"non-numeric data on line {n}") from None
            if not all(math.isfinite(x) for x in vals):
                raise ValueError(f"non-finite data on line {n}")
            rows.append(dict(zip(HEADER, vals)))
    if len(rows) < 2:
        raise ValueError("need at least two rows")
    if abs(rows[0]["t"]) > 1e-10:
        raise ValueError("times must start at zero")
    if any(b["t"] <= a["t"] for a, b in zip(rows, rows[1:])):
        raise ValueError("timestamps must be strictly increasing")
    dt = rows[1]["t"] - rows[0]["t"]
    if any(
        abs(rows[i]["t"] - rows[i - 1]["t"] - dt) > 1e-10 for i in range(1, len(rows))
    ):
        raise ValueError("non-uniform time grid")
    return rows


def _positive(*xs):
    if not all(math.isfinite(x) and x > 0 for x in xs):
        raise ValueError("mass, gravity, and inertia must be finite and positive")


def budget(rows, mass=1800.0, g=9.81) -> dict:
    _positive(mass, g)
    duration = rows[-1]["t"] - rows[0]["t"]
    available = math.fsum(
        (rows[i]["up"] + rows[i - 1]["up"]) * 0.5 * (rows[i]["t"] - rows[i - 1]["t"])
        for i in range(1, len(rows))
    )
    required = mass * (rows[-1]["v"] - rows[0]["v"] + g * duration)
    return {
        "available_Ns": available,
        "required_Ns": required,
        "shortfall_Ns": max(0.0, required - available),
        "residual_Ns": available - required,
        "fraction": available / required if required > 1e-12 else None,
        "duration_s": duration,
    }


def replay(rows, mass=1800.0, g=9.81, inertia=767.775) -> dict:
    _positive(mass, g, inertia)
    h = v = angle = omega = 0.0
    released = False
    release_s = None
    apex = peak = err = 0.0
    for i, row in enumerate(rows):
        if i:
            prev, dt = rows[i - 1], row["t"] - rows[i - 1]["t"]
            if released or prev["up"] >= mass * g:
                first = not released
                released = True
                torque = 0.0 if first else prev["moment"]
                nv = v + dt * (prev["up"] / mass - g)
                no = omega + dt * torque / inertia
                h += dt * (v + nv) * 0.5
                angle += dt * (omega + no) * 0.5
                v, omega = nv, no
                if release_s is None:
                    release_s = row["t"]
            if h < -1e-9:
                raise ValueError("computed height fell below start datum")
        for key, val in zip(("h", "v", "angle", "omega"), (h, v, angle, omega)):
            err = max(err, abs(val - row[key]))
        apex = max(apex, h)
        peak = max(peak, abs(angle))
    if err > 2e-8:
        raise ValueError("stored state disagrees with replay")
    if release_s is None:
        raise ValueError("vehicle never released")
    dt = rows[-1]["t"] - rows[-2]["t"]
    nv = v + dt * (rows[-1]["up"] / mass - g)
    if h + dt * (v + nv) * 0.5 >= 0.0:
        raise ValueError(
            "history must end one interval before predicted height below start datum"
        )
    deg = 180.0 / math.pi
    return {
        "release_s": release_s,
        "apex_m": apex,
        "peak_abs_deg": peak * deg,
        "last_s": rows[-1]["t"],
        "final_deg": angle * deg,
        "final_rate_deg_s": omega * deg,
        "max_state_error": err,
    }


def example(folder: Path) -> dict:
    p = read(folder / "prescribed.csv")
    r = read(folder / "released.csv")
    if (
        len(p) != 7801
        or len(r) != 2162
        or any(abs(x[1]["t"] - x[0]["t"] - 0.0004) > 1e-10 for x in (p, r))
    ):
        raise ValueError("unexpected example lengths or time steps")
    for a, b in zip(p, r):
        if any(abs(a[k] - b[k]) > 1e-8 for k in ("left", "right")):
            raise ValueError("command speed histories differ")
    return {
        "prescribed": budget(p),
        "released": replay(r),
        "command_samples": min(len(p), len(r)),
    }


def _self_test():
    def check(ok, msg):
        if not ok:
            raise RuntimeError(msg)

    def rejects(fn):
        try:
            fn()
        except ValueError:
            return
        raise RuntimeError("rejection example was accepted")

    b = budget(
        [{"t": 0.0, "up": 10.0, "v": 0.0}, {"t": 1.0, "up": 10.0, "v": 0.0}], 2, 5
    )
    check(
        abs(b["fraction"] - 1.0) < 1e-12 and b["residual_Ns"] == 0.0, "budget example"
    )
    rows = [
        {
            "t": 0.0,
            "h": 0.0,
            "v": 0.0,
            "angle": 0.0,
            "omega": 0.0,
            "up": 14.0,
            "moment": 9.0,
        },
        {
            "t": 1.0,
            "h": 1.0,
            "v": 2.0,
            "angle": 0.0,
            "omega": 0.0,
            "up": 2.0,
            "moment": 0.2,
        },
        {
            "t": 2.0,
            "h": 1.0,
            "v": -2.0,
            "angle": 0.1,
            "omega": 0.2,
            "up": 2.0,
            "moment": 0.0,
        },
    ]
    out = replay(rows, 2, 5, 1)
    check(
        out["release_s"] == 1.0 and out["max_state_error"] < 1e-12,
        "replay positive/last sample",
    )
    bad = [dict(r) for r in rows]
    bad[-1]["h"] += 1e-4
    rejects(lambda: replay(bad, 2, 5, 1))
    rejects(lambda: replay([dict(r, up=0.0) for r in rows], 2, 5, 1))
    rejects(lambda: replay(rows[:-1], 2, 5, 1))
    with tempfile.TemporaryDirectory() as d:
        p = Path(d) / "bad.csv"
        p.write_text(",".join(HEADER) + "\n0,0,0,0,0,0,0,nan,0\n1,0,0,0,0,0,0,1,0\n")
        rejects(lambda: read(p))
        p.write_text(
            ",".join(HEADER)
            + "\n"
            + "\n".join(f"{t},0,0,0,0,0,0,1,0" for t in (0.0, 1.0, 1.0 - 1e-12))
            + "\n"
        )
        rejects(lambda: read(p))


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="Offline virtual flight audit")
    ap.add_argument(
        "folder",
        nargs="?",
        type=Path,
        default=Path(__file__).resolve().parents[1] / "assets",
    )
    ap.add_argument("--budget", type=Path)
    ap.add_argument("--mass", type=float)
    ap.add_argument("--gravity", type=float)
    ap.add_argument("--self-test", action="store_true")
    a = ap.parse_args(argv)
    if not a.budget and (a.mass is not None or a.gravity is not None):
        ap.error("--mass and --gravity require --budget")
    try:
        if a.self_test:
            _self_test()
            return 0
        if a.budget:
            result = budget(
                read(a.budget),
                1800.0 if a.mass is None else a.mass,
                9.81 if a.gravity is None else a.gravity,
            )
        else:
            result = example(a.folder)
        print(json.dumps(result, indent=2, allow_nan=False))
        return 0
    except (OSError, ValueError, OverflowError, csv.Error) as e:
        print(f"error: {e}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
