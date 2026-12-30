"""Accessible inertia teaching extension for check_flight.py (Python 3.10+, stdlib).

Torque is frozen piecewise from each previous sample. The temporal moment
computes the unscaled angle first as (end * J - integral(t * torque dt)) / I;
factor scaling divides that angle. Before scaling, the CLI checks the temporal
moment result against the stored angle within 1e-7 degrees.
Run: python3 -B scripts/inertia.py --factor 1.25
"""

import argparse
import csv
import json
import math
import sys
from pathlib import Path

import check_flight

MASS = 1800.0
GRAVITY = 9.81
BASE_INERTIA = 767.775
SCOPE = "Frozen torque at the recorded end time"
DEG_PER_RAD = 180.0 / math.pi
PARITY_TOLERANCE_DEG = 1e-7


def response(rows, factor):
    """Roll response at BASE_INERTIA * factor for frozen recorded torque."""
    if not math.isfinite(factor) or factor <= 0.0:
        raise ValueError("factor must be finite and positive")
    inertia = BASE_INERTIA * factor
    if not math.isfinite(inertia) or inertia < sys.float_info.min:
        raise ValueError("scaled inertia overflowed or is zero/subnormal")

    end = rows[-1]["t"]
    weight = MASS * GRAVITY
    released = False
    intervals = []
    for i in range(1, len(rows)):
        prev = rows[i - 1]
        a = prev["t"]
        b = rows[i]["t"]
        dt = b - a
        if not released:
            if prev["up"] >= weight:
                released = True
            continue
        intervals.append((prev["moment"], dt, (a + b) * 0.5))

    if not released:
        raise ValueError("vehicle never released")

    try:
        impulse = math.fsum(torque * dt for torque, dt, _ in intervals)
        first_time_moment = math.fsum(
            torque * dt * mid for torque, dt, mid in intervals
        )
        base_angle_rad = (end * impulse - first_time_moment) / BASE_INERTIA
        angle_rad = base_angle_rad / factor
        rate = impulse / inertia
        out = {
            "factor": factor,
            "inertia_kg_m2": inertia,
            "original_deg": rows[-1]["angle"] * DEG_PER_RAD,
            "replay_deg": angle_rad * DEG_PER_RAD,
            "final_rate_deg_s": rate * DEG_PER_RAD,
            "end_s": end,
            "torque_impulse_Nm_s": impulse,
            "scope": SCOPE,
        }
    except (OverflowError, ZeroDivisionError, ValueError):
        raise ValueError("non-finite response") from None
    if not all(math.isfinite(v) for v in out.values() if isinstance(v, float)):
        raise ValueError("non-finite response")
    return out


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="Inertia scaling audit on released flight")
    ap.add_argument(
        "--factor",
        type=float,
        default=1.0,
        help="inertia multiplier (finite, positive, non-subnormal inertia)",
    )
    try:
        args = ap.parse_args(argv)
    except SystemExit as exc:
        return int(exc.code or 0)

    try:
        path = Path(__file__).resolve().parents[1] / "assets" / "released.csv"
        rows = check_flight.read(path)
        check_flight.replay(rows)
        unit = response(rows, 1.0)
        difference = abs(unit["replay_deg"] - unit["original_deg"])
        if not math.isfinite(difference) or difference > PARITY_TOLERANCE_DEG:
            raise ValueError("factor 1 temporal-moment angle differs from stored angle")
        result = unit if args.factor == 1.0 else response(rows, args.factor)
        print(json.dumps(result, indent=2, allow_nan=False))
        return 0
    except (OSError, ValueError, OverflowError, csv.Error) as e:
        print(f"error: {e}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
