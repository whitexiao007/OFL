# score.py — offline scorer for protocol "floor-slot-1". Stdlib only, pure function.
import math

_TOL = 1e-12
_TS = 1e-9


def _num(v, what):
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v):
        raise ValueError(f"invalid/non-finite {what}: {v!r}")
    return float(v)


def _int(v, what):
    if isinstance(v, bool) or not isinstance(v, int) or v <= 0:
        raise ValueError(f"invalid {what}: {v!r}")
    return v


def _get(d, k, what):
    if not isinstance(d, dict) or k not in d:
        raise ValueError(f"missing {k} in {what}")
    return d[k]


def assess(protocol, records):
    dim = protocol["dimensions_m"]
    L, span, slot = float(dim["length"]), float(dim["span"]), float(dim["slot"])
    w, end = float(protocol["write_s"]), float(protocol["end_s"])
    lo, hi = float(protocol["late_s"][0]), float(protocol["late_s"][1])
    co_cap = float(protocol["max_courant"])
    fcap = float(protocol["max_flux_error_fraction"])
    zf, zv = float(protocol["zero_force_abs_N"]), float(protocol["zero_speed_abs_m_s"])
    rcap = float(protocol["max_relative_change"])
    names = [c[0] for c in protocol["cases"]]
    spec = {c[0]: c for c in protocol["cases"]}
    if len(set(names)) != len(names) or not isinstance(records, dict):
        raise ValueError("bad protocol/records")
    if set(records) != set(names):
        raise ValueError("records must match protocol case names exactly")
    n_write = int(round(end / w))
    n_late = sum(1 for k in range(1, n_write + 1) if lo - _TS <= k * w <= hi + _TS)

    out = {}
    for name in names:
        nx, dt, speed = spec[name][1], float(spec[name][2]), float(spec[name][3])
        r = records[name]
        _int(_get(r, "nx", name), name + ".nx")
        if r["nx"] != nx:
            raise ValueError(f"{name}: grid nx {r['nx']} != {nx}")
        if _num(_get(r, "dt", name), name + ".dt") != dt:
            raise ValueError(f"{name}: time step mismatch")
        if _num(_get(r, "speed", name), name + ".speed") != speed:
            raise ValueError(f"{name}: speed mismatch")
        _int(_get(r, "steps", name), name + ".steps")
        if r["steps"] != int(round(end / dt)):
            raise ValueError(f"{name}: step count {r['steps']} != {round(end / dt)}")
        _int(_get(r, "cells", name), name + ".cells")
        if r["cells"] != nx * (nx // 4):
            raise ValueError(f"{name}: cells {r['cells']} != {nx * (nx // 4)}")
        if _get(r, "mesh_ok", name) is not True:
            raise ValueError(f"{name}: mesh_ok false")
        co = _num(_get(r, "max_co", name), name + ".max_co")
        if co < 0.0 or co > co_cap:
            raise ValueError(f"{name}: Courant {r['max_co']} outside [0, {co_cap}]")
        frames = _get(r, "frames", name)
        if not isinstance(frames, list) or len(frames) != n_write:
            raise ValueError(f"{name}: need {n_write} frames on write grid")
        imposed = -slot * span * speed
        ferr_max, peak, late = 0.0, -math.inf, []
        for i, fr in enumerate(frames):
            tag = f"{name}.frame[{i}]"
            t = _num(_get(fr, "t_s", tag), tag + ".t_s")
            if abs(t - (i + 1) * w) > _TS:
                raise ValueError(f"{tag}: time {t} off write grid")
            if i and t <= _num(frames[i - 1]["t_s"], tag + ".prev"):
                raise ValueError(f"{tag}: time not strictly increasing")
            p = _get(fr, "floor_Pa", tag)
            if not isinstance(p, list) or len(p) != nx:
                raise ValueError(f"{tag}: floor_Pa must be list of nx={nx}")
            vals = [_num(v, tag + ".Pa") for v in p]
            inlet = _num(_get(fr, "inlet_m3_s", tag), tag + ".inlet")
            if abs(inlet - imposed) > _TOL:
                raise ValueError(f"{tag}: inlet {inlet} != imposed {imposed}")
            outlet = _num(_get(fr, "outlet_m3_s", tag), tag + ".outlet")
            err = abs(inlet + outlet)
            lim = fcap * abs(imposed) if imposed else _TOL
            if err > lim:
                raise ValueError(f"{tag}: flux residual {err} > limit {lim}")
            ferr_max = max(ferr_max, err)
            vmax = _num(_get(fr, "max_speed_m_s", tag), tag + ".max_speed")
            if vmax < 0.0:
                raise ValueError(f"{tag}: negative max_speed {vmax}")
            force = math.fsum(vals) * (L / nx) * span
            if name == "rest" and (vmax > zv or abs(force) > zf):
                raise ValueError(f"{tag}: rest case not quiescent")
            if lo - _TS <= t <= hi + _TS:
                late.append(force)
                peak = max(peak, max(vals))
        if len(late) != n_late:
            raise ValueError(f"{name}: missing late samples")
        mean = math.fsum(
            0.5 * (late[i] + late[i + 1]) * w for i in range(len(late) - 1)
        ) / ((len(late) - 1) * w)
        out[name] = {"mean_N": mean, "peak_Pa": peak, "max_flux_error_m3_s": ferr_max}

    if not out["reference"]["mean_N"] > 0:
        raise ValueError("reference mean_N must be positive")
    changes, hold = {}, False
    for nm in names[2:]:
        d = {}
        for k in ("mean_N", "peak_Pa"):
            frac = abs(out[nm][k] - out["reference"][k]) / out["reference"][k]
            d[k] = frac
            hold = hold or frac > rcap
        changes[nm] = d
    return {"decision": "HOLD" if hold else "PASS", "cases": out, "changes": changes}
