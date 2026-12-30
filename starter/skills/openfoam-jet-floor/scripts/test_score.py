# test_score.py — independent analytic tests. Run from repo root:
#   python3 -m unittest discover -s tests -v
import json, unittest
from pathlib import Path
import score

PROTO = json.loads(
    (Path(__file__).resolve().parents[1] / "references/protocol.json").read_text()
)


def mk_rec(nx, dt, speed, pa_fn, mesh=True, co=0.5):
    inlet = -0.01 * 0.01 * speed
    frames = [
        {
            "t_s": round(k * 0.03, 10),
            "floor_Pa": [pa_fn(round(k * 0.03, 10))] * nx,
            "inlet_m3_s": inlet,
            "outlet_m3_s": -inlet,
            "max_speed_m_s": 0.0 if speed == 0.0 else 0.05,
        }
        for k in range(1, 13)
    ]
    return {
        "nx": nx,
        "dt": dt,
        "speed": speed,
        "steps": round(0.36 / dt),
        "cells": nx * (nx // 4),
        "mesh_ok": mesh,
        "max_co": co,
        "frames": frames,
    }


def base(fine_pa=2.0, half_pa=2.0):
    return {
        "rest": mk_rec(80, 0.001, 0.0, lambda t: 0.0),
        "reference": mk_rec(80, 0.001, 0.15, lambda t: 2.0),
        "fine": mk_rec(128, 0.001, 0.15, lambda t: fine_pa),
        "half": mk_rec(80, 0.0005, 0.15, lambda t: half_pa),
    }


class ScoreTests(unittest.TestCase):
    def test_pass_analytic_constant(self):
        r = score.assess(PROTO, base())  # 2 Pa * 0.08*0.01 m2 = 0.0016 N
        self.assertEqual(r["decision"], "PASS")
        self.assertAlmostEqual(r["cases"]["reference"]["mean_N"], 0.0016, places=15)
        self.assertAlmostEqual(r["cases"]["fine"]["peak_Pa"], 2.0, places=12)
        self.assertEqual(r["changes"]["fine"]["mean_N"], 0.0)

    def test_trapezoid_changed_endpoints(self):
        ramp = lambda t: 2.0 + 10.0 * (t - 0.24)  # linear late ramp
        recs = {
            "rest": mk_rec(80, 0.001, 0.0, lambda t: 0.0),
            "reference": mk_rec(80, 0.001, 0.15, ramp),
            "fine": mk_rec(128, 0.001, 0.15, ramp),
            "half": mk_rec(80, 0.0005, 0.15, ramp),
        }
        r = score.assess(PROTO, recs)
        self.assertEqual(r["decision"], "PASS")
        self.assertAlmostEqual(r["cases"]["reference"]["mean_N"], 0.00208, places=12)
        self.assertAlmostEqual(r["cases"]["reference"]["peak_Pa"], 3.2, places=12)

    def test_hold_on_fine_change(self):
        r = score.assess(PROTO, base(fine_pa=2.2))
        self.assertEqual(r["decision"], "HOLD")
        self.assertAlmostEqual(r["changes"]["fine"]["mean_N"], 0.10, places=12)
        self.assertEqual(r["changes"]["half"]["peak_Pa"], 0.0)

    def test_edge_boundary_inclusive(self):
        recs = base()
        recs["reference"]["max_co"] = 0.8  # exactly at cap: valid
        self.assertEqual(score.assess(PROTO, recs)["decision"], "PASS")

    def test_flux_limit_rest_absolute(self):
        recs = base()
        for f in recs["rest"]["frames"]:
            f["outlet_m3_s"] = 1e-12  # == absolute limit: must pass
        self.assertEqual(score.assess(PROTO, recs)["decision"], "PASS")
        recs["rest"]["frames"][0]["outlet_m3_s"] = (
            2e-12  # above absolute limit: must raise
        )
        with self.assertRaises(ValueError):
            score.assess(PROTO, recs)

    def test_flux_limit_moving_relative(self):
        a = 0.01 * 0.01 * 0.15  # |imposed| of reference case
        lim = PROTO["max_flux_error_fraction"] * a
        recs = base()
        recs["reference"]["frames"][1]["outlet_m3_s"] = (
            a + 0.5 * lim
        )  # below relative limit: pass
        self.assertEqual(score.assess(PROTO, recs)["decision"], "PASS")
        recs["reference"]["frames"][2]["outlet_m3_s"] = (
            a + 1.5 * lim
        )  # above relative limit: raise
        with self.assertRaises(ValueError):
            score.assess(PROTO, recs)

    def test_inlet_message_signed(self):
        recs = base()
        recs["reference"]["frames"][0]["inlet_m3_s"] = 0.0
        with self.assertRaises(ValueError) as cm:
            score.assess(PROTO, recs)
        self.assertIn("!= imposed " + repr(-0.01 * 0.01 * 0.15), str(cm.exception))

    def test_corrupt_raises(self):
        def corrupt(mut):
            recs = base()
            mut(recs)
            with self.assertRaises(ValueError):
                score.assess(PROTO, recs)

        corrupt(lambda rs: rs["reference"]["frames"].pop(3))  # missing sample
        corrupt(lambda rs: rs["reference"]["frames"].reverse())  # time ordering
        corrupt(
            lambda rs: rs["reference"]["frames"][0].__setitem__("inlet_m3_s", 0.0)
        )  # wrong inlet
        corrupt(
            lambda rs: rs["reference"]["frames"][0].__setitem__("outlet_m3_s", 1.49e-5)
        )  # flux residual
        corrupt(lambda rs: rs["fine"].__setitem__("mesh_ok", False))
        corrupt(lambda rs: rs["fine"].__setitem__("max_co", 0.81))
        corrupt(lambda rs: rs["fine"].__setitem__("nx", 80))  # wrong grid
        corrupt(lambda rs: rs["half"].__setitem__("dt", 0.001))  # wrong step
        corrupt(
            lambda rs: rs["rest"]["frames"][5].__setitem__("max_speed_m_s", 1e-9)
        )  # rest movement
        corrupt(
            lambda rs: rs["rest"]["frames"][5].__setitem__("floor_Pa", [2.0] * 80)
        )  # rest force
        corrupt(
            lambda rs: rs["reference"]["frames"][7]["floor_Pa"].__setitem__(
                0, float("nan")
            )
        )
        corrupt(
            lambda rs: rs["fine"].__setitem__("cells", 128 * 120)
        )  # cells != nx*(nx//4)
        corrupt(lambda rs: rs["fine"].__setitem__("max_co", -0.4))  # negative Courant
        corrupt(
            lambda rs: rs["reference"]["frames"][3].__setitem__("max_speed_m_s", -1e-6)
        )  # negative max_speed
        corrupt(lambda rs: rs.pop("half"))  # missing case
        corrupt(
            lambda rs: rs["reference"].__setitem__(
                "frames",
                [dict(f, floor_Pa=[-1.0] * 80) for f in rs["reference"]["frames"]],
            )
        )  # reference not positive


if __name__ == "__main__":
    unittest.main()
