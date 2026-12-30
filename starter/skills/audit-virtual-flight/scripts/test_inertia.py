"""Regression tests for inertia.py.

Run from the scripts directory with:
    python3 -B -m unittest -v test_inertia
"""

import io
import json
import math
import sys
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))

import check_flight
import inertia

DEG = 180.0 / math.pi


def synthetic_rows(moment_by_time, release_up=True):
    weight = inertia.MASS * inertia.GRAVITY
    times = [float(i) for i in range(7)]
    rows = []
    for t in times:
        up = 0.0 if t == 0.0 else (weight + 50.0 if release_up else weight * 0.5)
        rows.append(
            {
                "t": t,
                "h": 0.0,
                "v": 0.0,
                "angle": 0.0,
                "omega": 0.0,
                "left": 0.0,
                "right": 0.0,
                "up": up,
                "moment": moment_by_time.get(t, 0.0),
            }
        )
    return rows


class InertiaTests(unittest.TestCase):
    def test_synthetic_grid_is_unit_spaced(self):
        rows = synthetic_rows({2.0: 30.0})
        self.assertEqual(
            [row["t"] for row in rows], [0.0, 1.0, 2.0, 3.0, 4.0, 5.0, 6.0]
        )

    def test_1_rectangular_torque_after_ignored_first_interval(self):
        # [0,1] is unreleased; [1,2] triggers release and its torque is ignored.
        # Row 2 torque (40 N*m) is held over [2,4]; the t=4 row ends integration.
        weight = inertia.MASS * inertia.GRAVITY
        rows = [
            {"t": 0.0, "up": 0.0, "moment": 999.0},
            {"t": 1.0, "up": weight + 1.0, "moment": 123.0},
            {"t": 2.0, "up": weight + 1.0, "moment": 40.0},
            {"t": 3.0, "up": weight + 1.0, "moment": 40.0},
            {"t": 4.0, "up": weight + 1.0, "moment": 77.0, "angle": 0.25},
        ]
        i_scaled = inertia.BASE_INERTIA * 1.5
        out = inertia.response(rows, 1.5)
        expected_j = 80.0
        expected_angle = 40.0 * 2.0 * (4.0 - 3.0) / i_scaled
        self.assertAlmostEqual(out["torque_impulse_Nm_s"], expected_j, places=9)
        self.assertAlmostEqual(out["replay_deg"], expected_angle * DEG, places=9)
        self.assertAlmostEqual(
            out["final_rate_deg_s"], (expected_j / i_scaled) * DEG, places=9
        )
        self.assertAlmostEqual(out["original_deg"], 0.25 * DEG, places=9)
        self.assertEqual(out["end_s"], 4.0)
        self.assertEqual(out["inertia_kg_m2"], i_scaled)

    def test_2_equal_impulse_earlier_vs_later_pulse(self):
        early_rows = synthetic_rows({2.0: 30.0})
        late_rows = synthetic_rows({4.0: 30.0})
        end = 6.0
        i_scaled = inertia.BASE_INERTIA
        early = inertia.response(early_rows, 1.0)
        late = inertia.response(late_rows, 1.0)
        self.assertAlmostEqual(early["torque_impulse_Nm_s"], 30.0, places=9)
        self.assertAlmostEqual(late["torque_impulse_Nm_s"], 30.0, places=9)
        self.assertAlmostEqual(
            early["replay_deg"], 30.0 * (end - 2.5) / i_scaled * DEG, places=9
        )
        self.assertAlmostEqual(
            late["replay_deg"], 30.0 * (end - 4.5) / i_scaled * DEG, places=9
        )
        self.assertGreater(early["replay_deg"], late["replay_deg"])
        self.assertGreater(early["replay_deg"] - late["replay_deg"], 1.0)

    def test_3_archive_factor_1_25_and_factor_1_parity(self):
        path = Path(inertia.__file__).resolve().parents[1] / "assets" / "released.csv"
        rows = check_flight.read(path)
        original = check_flight.replay(rows)
        out = inertia.response(rows, 1.25)
        for key in (
            "factor",
            "inertia_kg_m2",
            "original_deg",
            "replay_deg",
            "final_rate_deg_s",
            "end_s",
            "torque_impulse_Nm_s",
        ):
            self.assertTrue(math.isfinite(out[key]), key)
        self.assertEqual(out["scope"], inertia.SCOPE)
        self.assertAlmostEqual(out["inertia_kg_m2"], 767.775 * 1.25, places=9)

        weight = inertia.MASS * inertia.GRAVITY
        i_new = inertia.BASE_INERTIA * 1.25
        released = False
        expected_rad = 0.0
        for k in range(1, len(rows)):
            prev, cur = rows[k - 1], rows[k]
            if not released and prev["up"] < weight:
                continue
            if not released:
                released = True
                continue
            dt = cur["t"] - prev["t"]
            expected_rad += (
                prev["moment"]
                * dt
                * (rows[-1]["t"] - (prev["t"] + cur["t"]) * 0.5)
                / i_new
            )
        self.assertAlmostEqual(out["replay_deg"], expected_rad * DEG, places=7)
        self.assertAlmostEqual(out["original_deg"], original["final_deg"], delta=1e-4)

        unit = inertia.response(rows, 1.0)
        self.assertAlmostEqual(unit["replay_deg"], rows[-1]["angle"] * DEG, delta=1e-7)
        self.assertAlmostEqual(
            unit["final_rate_deg_s"], original["final_rate_deg_s"], delta=1e-6
        )

        stdout = io.StringIO()
        with redirect_stdout(stdout):
            code = inertia.main(["--factor", "1"])
        self.assertEqual(code, 0)
        cli_result = json.loads(stdout.getvalue())
        self.assertAlmostEqual(
            cli_result["replay_deg"], cli_result["original_deg"], delta=1e-7
        )

    def test_cli_factor_1_rejects_temporal_moment_mismatch(self):
        fake = {"replay_deg": 10.0, "original_deg": 10.0 + 2e-7}
        err = io.StringIO()
        out = io.StringIO()
        with (
            mock.patch.object(inertia.check_flight, "read", return_value=[]),
            mock.patch.object(inertia.check_flight, "replay", return_value={}),
            mock.patch.object(inertia, "response", return_value=fake),
            redirect_stderr(err),
            redirect_stdout(out),
        ):
            code = inertia.main(["--factor", "1"])
        self.assertEqual(code, 2)
        self.assertTrue(err.getvalue().startswith("error:"))
        self.assertEqual(out.getvalue(), "")

        # Failed baseline must also block every scaled response.
        fake_scaled = {"factor": 2.0, "replay_deg": 3.0, "original_deg": 10.0}
        with (
            mock.patch.object(inertia.check_flight, "read", return_value=[]),
            mock.patch.object(inertia.check_flight, "replay", return_value={}),
            mock.patch.object(inertia, "response", return_value=fake_scaled),
            redirect_stdout(io.StringIO()),
            redirect_stderr(io.StringIO()),
        ):
            self.assertEqual(inertia.main(["--factor", "2"]), 2)

    def test_4_rejections_and_edge_cases(self):
        good = synthetic_rows({2.0: 10.0})
        subnormal_factor = (0.5 * sys.float_info.min) / inertia.BASE_INERTIA
        for bad_factor in (
            0.0,
            -2.0,
            float("nan"),
            float("inf"),
            float("-inf"),
            1e308,
            5e-324,
            subnormal_factor,
        ):
            with self.assertRaises(ValueError, msg=str(bad_factor)):
                inertia.response(good, bad_factor)
        never_released = synthetic_rows({2.0: 10.0}, release_up=False)
        with self.assertRaises(ValueError):
            inertia.response(never_released, 1.0)

        err = io.StringIO()
        with redirect_stderr(err):
            code = inertia.main(["--factor", "0"])
        self.assertEqual(code, 2)
        self.assertTrue(err.getvalue().startswith("error:"))

    def test_cli_rejects_unknown_and_malformed_arguments(self):
        for argv in (["--unknown-option", "3"], ["--factor", "not-a-number"]):
            err = io.StringIO()
            out = io.StringIO()
            with redirect_stderr(err), redirect_stdout(out):
                code = inertia.main(argv)
            self.assertEqual(code, 2)
            self.assertEqual(out.getvalue(), "")


if __name__ == "__main__":
    unittest.main()
