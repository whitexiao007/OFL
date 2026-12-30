"""Audit frozen vertical force histories against target flight samples."""

import argparse
import csv
import json
import math
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import check_flight

SCOPE = "Frozen vertical loads, linear interpolation, no contact"


def _finite(value):
    if not math.isfinite(value):
        raise ValueError("non-finite result")
    return value


def integrate(rows, mass, g):
    try:
        if not all(math.isfinite(x) and x > 0 for x in (mass, g)):
            raise ValueError("mass and gravity must be finite and positive")
        if len(rows) < 2:
            raise ValueError("need at least two rows")
        for r in rows:
            if not all(math.isfinite(r[k]) for k in ("t", "h", "v", "up")):
                raise ValueError("non-finite sample")
        if any(b["t"] <= a["t"] for a, b in zip(rows, rows[1:])):
            raise ValueError("times must be strictly increasing")
    except (TypeError, KeyError) as exc:
        raise ValueError("invalid samples") from exc

    h, v = rows[0]["h"], rows[0]["v"]
    max_err, peak_time = 0.0, rows[0]["t"]
    for prev, row in zip(rows, rows[1:]):
        dt = _finite(row["t"] - prev["t"])
        a, b = prev["up"] / mass - g, row["up"] / mass - g
        h = _finite(h + v * dt + (2 * a + b) * dt**2 / 6)
        v = _finite(v + (a + b) * dt / 2)
        err = _finite(abs(h - row["h"]))
        if err > max_err:
            max_err, peak_time = err, row["t"]
    out = check_flight.budget(rows, mass, g)
    fraction = out["fraction"]
    if fraction is not None:
        fraction = _finite(fraction)
    return {
        "available_Ns": _finite(out["available_Ns"]),
        "required_Ns": _finite(out["required_Ns"]),
        "fraction": fraction,
        "end_velocity_error_m_s": _finite(v - rows[-1]["v"]),
        "end_height_error_m": _finite(h - rows[-1]["h"]),
        "max_abs_height_error_m": _finite(max_err),
        "peak_time_s": _finite(peak_time),
    }


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--csv", type=Path)
    ap.add_argument("--mass", type=float)
    ap.add_argument("--gravity", type=float)
    a = ap.parse_args(argv)
    for name, value in (("--mass", a.mass), ("--gravity", a.gravity)):
        if value is not None and (not math.isfinite(value) or value <= 0):
            ap.error(f"{name} must be finite and positive")
    if a.csv is None and (a.mass is not None or a.gravity is not None):
        ap.error("--mass and --gravity require --csv")
    if a.csv is not None and (a.mass is None or a.gravity is None):
        ap.error("--csv requires --mass and --gravity")
    try:
        if a.csv is not None:
            result = {
                "custom": integrate(check_flight.read(a.csv), a.mass, a.gravity),
                "scope": SCOPE,
            }
        else:
            folder = Path(__file__).resolve().parents[1] / "assets" / "timing"
            result = {
                name: integrate(check_flight.read(folder / f"{name}.csv"), 10.0, 10.0)
                for name in ("steady", "early", "late")
            }
            result["scope"] = SCOPE
        print(json.dumps(result, allow_nan=False, indent=2))
        return 0
    except (OSError, ValueError, OverflowError, csv.Error) as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
