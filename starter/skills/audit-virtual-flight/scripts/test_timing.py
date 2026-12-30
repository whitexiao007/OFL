import contextlib
import io
import json
from pathlib import Path
import sys
import tempfile
import unittest

import check_flight
import timing


class TimingTests(unittest.TestCase):
    def test_bundled_fixtures(self):
        folder = Path(__file__).resolve().parents[1] / "assets" / "timing"
        for name, drift in (("steady", 0.0), ("early", 0.75), ("late", -0.75)):
            with self.subTest(name=name):
                out = timing.integrate(
                    check_flight.read(folder / f"{name}.csv"), 10.0, 10.0
                )
                self.assertEqual(out["fraction"], 1.0)
                self.assertAlmostEqual(out["end_height_error_m"], drift, places=11)

    def test_constant_acceleration_nonzero_start(self):
        mass, g, up, h0, v0 = 4.0, 10.0, 60.0, 3.0, -2.0
        a = up / mass - g
        times = (0.0, 0.25, 0.75, 1.5)
        rows = [
            {"t": t, "up": up, "h": h0 + v0 * t + 0.5 * a * t * t, "v": v0 + a * t}
            for t in times
        ]
        out = timing.integrate(rows, mass, g)
        self.assertAlmostEqual(out["end_height_error_m"], 0.0, places=12)
        self.assertAlmostEqual(out["end_velocity_error_m_s"], 0.0, places=12)
        self.assertLess(out["max_abs_height_error_m"], 1e-12)
        self.assertEqual(out["peak_time_s"], times[0])
        rows[2] = dict(rows[2], h=rows[2]["h"] + 1.0)
        self.assertEqual(timing.integrate(rows, mass, g)["peak_time_s"], times[2])

    def test_overflow_results_raise(self):
        big = sys.float_info.max
        rows = [
            {"t": -big, "h": big, "v": big, "up": big},
            {"t": big, "h": -big, "v": -big, "up": big},
        ]
        with self.assertRaises((ValueError, OverflowError)):
            timing.integrate(rows, 1e-300, 1e-300)
        for value in (float("nan"), float("inf"), -float("inf")):
            with self.assertRaises(ValueError):
                timing._finite(value)

    def test_invalid_integrate_calls(self):
        good = [
            {"t": 0.0, "h": 0.0, "v": 0.0, "up": 10.0},
            {"t": 1.0, "h": 0.0, "v": 0.0, "up": 10.0},
        ]
        for mass, g in (
            (0, 1),
            (-1, 1),
            (1, 0),
            (1, -2),
            (float("nan"), 1),
            (float("inf"), 1),
            (1, float("nan")),
        ):
            with self.assertRaises(ValueError):
                timing.integrate(good, mass, g)
        bad_rows = [
            good[:1],
            list(reversed(good)),
            [good[0], dict(good[1], t=0.0)],
            [dict(good[0], up=float("nan")), good[1]],
            [dict(good[0], h=float("inf")), good[1]],
        ]
        for rows in bad_rows:
            with self.assertRaises(ValueError):
                timing.integrate(rows, 1.0, 1.0)

    def test_cli_errors(self):
        with contextlib.redirect_stderr(io.StringIO()):
            with tempfile.TemporaryDirectory() as tmp:
                missing = str(Path(tmp) / "timing.csv")
                self.assertEqual(
                    timing.main(["--csv", missing, "--mass", "1", "--gravity", "1"]), 2
                )
            for argv in (
                ["--mass", "1"],
                ["--csv", "x.csv", "--mass", "1"],
                ["--csv", "x.csv", "--mass", "-1", "--gravity", "1"],
                ["--csv", "x.csv", "--mass", "1", "--gravity", "nan"],
                ["--csv", "x.csv", "--mass", "1", "--gravity", "inf"],
            ):
                with self.assertRaises(SystemExit) as caught:
                    timing.main(argv)
                self.assertEqual(caught.exception.code, 2)

    def test_cli_csv_valid(self):
        buf = io.StringIO()
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "in.csv"
            path.write_text(
                "t,h,v,angle,omega,left,right,up,moment\n"
                "0,0,0,0,0,0,0,40,0\n"
                "1,0,0,0,0,0,0,40,0\n",
                encoding="utf-8",
            )
            with contextlib.redirect_stdout(buf):
                status = timing.main(
                    ["--csv", str(path), "--mass", "4", "--gravity", "10"]
                )
        self.assertEqual(status, 0)
        data = json.loads(buf.getvalue())
        self.assertEqual(data["scope"], timing.SCOPE)
        self.assertAlmostEqual(data["custom"]["end_velocity_error_m_s"], 0.0)
        self.assertTrue(buf.getvalue().startswith('{\n  "custom": {'))


if __name__ == "__main__":
    unittest.main()
