"""Reconcile every plotted sample and both impulse labels with the source records."""

from pathlib import Path
import json
import math
import check_flight as check
from inertia import response
from timing import integrate

ASSETS = Path(__file__).resolve().parents[1] / "assets"


def render():
    metrics = check.example(ASSETS)
    template = (ASSETS / "compare.html").read_text(encoding="utf-8")
    profiles = json.loads(template.split("const pulseStudy=", 1)[1].split(";", 1)[0])
    variants = {}
    for name, expected in (("steady", 0.0), ("early", 0.75), ("late", -0.75)):
        data = check.read(ASSETS / "timing" / (name + ".csv"))
        if [r["up"] for r in data] != profiles[name] or [r["t"] for r in data] != [
            0,
            0.25,
            0.5,
            0.75,
            1,
        ]:
            raise ValueError("force-timing plots differ from the fixtures")
        result = integrate(data, 10.0, 10.0)
        if (
            result["fraction"] != 1
            or result["end_height_error_m"] != expected
            or result["end_velocity_error_m_s"] != 0
        ):
            raise ValueError("timing comparison changed")
        variants[name] = result
    released = check.read(ASSETS / "released.csv")
    changed = response(released, 1.25)
    if abs(changed["replay_deg"] * 1.25 - metrics["released"]["final_deg"]) > 1e-7:
        raise ValueError("angular impulse does not reproduce the verified angle")
    metrics["exercises"] = {
        "timing": variants,
        "inertia_125_percent": changed,
        "mass_900_kg": check.budget(check.read(ASSETS / "prescribed.csv"), 900.0, 9.81),
        "scope": "Synthetic pulses and frozen air loads. No new vehicle CFD.",
    }
    prefix, marker, tail = template.partition("const d=")
    encoded, end, suffix = tail.partition(";")
    if not marker or not end:
        raise ValueError("missing audit display record")
    old = json.loads(encoded)
    new = {}
    for name, key in (("prescribed", "p"), ("released", "r")):
        rows = check.read(ASSETS / (name + ".csv"))
        view = [
            [r["t"], round(math.degrees(r["angle"]), 8), round(r["h"], 9)] for r in rows
        ]
        if len(view) != len(old[key]) or any(
            len(b) != 3
            or any(
                not math.isclose(x, y, abs_tol=1e-8, rel_tol=0) for x, y in zip(a, b)
            )
            for a, b in zip(view, old[key])
        ):
            raise ValueError("time, angle or rise disagrees with the archive")
        new[key] = view
    peak = max(rows, key=lambda row: row["up"])
    new.update(
        available=metrics["prescribed"]["available_Ns"],
        required=metrics["prescribed"]["required_Ns"],
        peakN=peak["up"],
        peakTime=peak["t"],
    )
    for k in ("available", "required", "peakN", "peakTime"):
        if not math.isclose(old[k], new[k], rel_tol=1e-12, abs_tol=1e-12):
            raise ValueError("display disagrees with the audit for " + k)
    return metrics, prefix + marker + json.dumps(
        new, separators=(",", ":"), allow_nan=False
    ) + end + suffix
