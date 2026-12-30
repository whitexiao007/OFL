"""Independent numerical identities and refusal tests for the three-study bundle."""

import csv
import hashlib
import json
import math
import os
import re
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import lab
import check_flight
import run_floor


class Contract(unittest.TestCase):
    def test_local_reading_paths_and_agent_entries(self):
        for f in ROOT.rglob("*.md"):
            if (
                "runs" in f.relative_to(ROOT).parts
                or ".git" in f.relative_to(ROOT).parts
            ):
                continue
            for link in re.findall(r"\]\(([^)]+)\)", f.read_text(encoding="utf-8")):
                if link.startswith(("https://", "http://", "#")):
                    continue
                path = (f.parent / link.split("#", 1)[0]).resolve()
                self.assertTrue(
                    path.is_relative_to(ROOT) and path.exists(), (f.name, link)
                )
        for f in (ROOT / "skills").glob("*/SKILL.md"):
            for config in (".agents", ".claude"):
                entry = ROOT / config / f.relative_to(ROOT)
                self.assertEqual(
                    entry.read_bytes().split(b"---")[1], f.read_bytes().split(b"---")[1]
                )
        self.assertIn("5–10", (ROOT / "README.md").read_text(encoding="utf-8"))

    def test_force_timing_with_exact_first_moment(self):
        import timing

        for name, expected in (("steady", 0.0), ("early", 0.75), ("late", -0.75)):
            data = check_flight.read(
                ROOT
                / "skills"
                / "audit-virtual-flight"
                / "assets"
                / "timing"
                / (name + ".csv")
            )

            # An entirely independent quadrature for the height contribution.
            # Simpson is exact for the quadratic (1-t) * linear acceleration.
            def weight(row):
                return (1 - row["t"]) * (row["up"] / 10.0 - 10.0)

            h = 0.0
            for a, b in zip(data, data[1:]):
                mid = {k: (a[k] + b[k]) * 0.5 for k in ("t", "up")}
                h += (b["t"] - a["t"]) * (weight(a) + 4 * weight(mid) + weight(b)) / 6.0
            result = timing.integrate(data, 10.0, 10.0)
            self.assertEqual(result["fraction"], 1.0)
            self.assertEqual(result["end_velocity_error_m_s"], 0.0)
            self.assertAlmostEqual(h, expected, places=13)
            self.assertAlmostEqual(result["end_height_error_m"], h, places=13)

    def test_impulse_edge_cases(self):
        for case in json.loads(
            Path(__file__).with_name("edge_cases.json").read_bytes()
        )["cases"]:
            with self.subTest(case=case["name"]):
                rows = [
                    dict(t=i / 2, up=c, v=v)
                    for i, (c, v) in enumerate(
                        zip(case["up_N"], (case["v0"], 0, case["v1"]))
                    )
                ]
                result = check_flight.budget(rows, mass=2, g=10)
                for key in ("available_Ns", "required_Ns", "residual_Ns", "fraction"):
                    self.assertEqual(case[key], result[key])

    def test_angular_impulse_and_apex(self):
        directory = ROOT / "skills/audit-virtual-flight/assets"

        def read(name):
            with (directory / name).open(newline="", encoding="utf-8") as f:
                return [{k: float(v) for k, v in r.items()} for r in csv.DictReader(f)]

        a, b = read("prescribed.csv"), read("released.csv")
        self.assertAlmostEqual(a[-1]["v"], a[0]["v"], places=8)

        # Uniform spacing permits endpoint weights independent of the production time integrator.
        def trap(rows):
            return (
                0.5 * rows[0]["up"]
                + math.fsum(r["up"] for r in rows[1:-1])
                + 0.5 * rows[-1]["up"]
            ) * 0.0004

        self.assertAlmostEqual(
            trap(a) / (1800 * 9.81 * 3.12), 0.507925925619074, places=11
        )
        start = next(i for i, r in enumerate(b) if r["up"] >= 1800 * 9.81)
        # Torque is enabled one step after release. Use its first temporal moment,
        # a single sum, rather than recomputing the trajectory by time stepping.
        angle = (
            math.fsum(
                (b[-1]["t"] - r["t"] - 0.0002) * r["moment"] for r in b[start + 1 : -1]
            )
            * 0.0004
            / 767.775
        )
        self.assertAlmostEqual(angle, b[-1]["angle"], places=11)
        self.assertAlmostEqual(math.degrees(angle), 14.25922071, places=6)
        self.assertAlmostEqual(max(r["h"] for r in b), 0.10977341, places=7)
        self.assertGreater(b[-1]["omega"], 0)
        self.assertLess(b[-1]["v"], 0)

    def test_slot_area_and_time_average(self):
        archive = json.loads((run_floor.HERE / "assets/record.json").read_bytes())
        grade, _ = run_floor.summarize(archive, run_floor.protocol(), False)
        for k, c in archive["cases"].items():
            past = c["frames"][-5:]
            self.assertEqual([f["t_s"] for f in past], [0.24, 0.27, 0.3, 0.33, 0.36])
            force = [0.0008 * math.fsum(f["floor_Pa"]) / c["nx"] for f in past]
            avg = sum(v * w for v, w in zip(force, (1, 2, 2, 2, 1))) / 8
            self.assertAlmostEqual(avg, grade["cases"][k]["mean_N"], places=16)
            self.assertEqual(
                max(max(f["floor_Pa"]) for f in past), grade["cases"][k]["peak_Pa"]
            )
            for f in c["frames"]:
                self.assertAlmostEqual(f["inlet_m3_s"], -0.0001 * c["speed"], places=12)
                self.assertLess(abs(f["inlet_m3_s"] + f["outlet_m3_s"]), 1.5e-8)
        self.assertEqual(grade["decision"], "PASS")

    def test_no_overwrite_missing_tools_no_silent_substitution(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "empty"
            with patch.dict(os.environ, {"PATH": ""}):
                with self.assertRaisesRegex(ValueError, "missing"):
                    lab.create_run(out, True)
            self.assertFalse(out.exists())
            out.mkdir()
            with self.assertRaises(ValueError):
                lab.create_run(out, False)

    def test_rerun_checks_derived_data(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "run"
            lab.create_run(out, False)
            lab.verify(out)
            destination = out / "result.json"
            report = json.loads(destination.read_bytes())
            report["audit"]["prescribed"]["fraction"] = 1.0
            lab.dump(destination, report)
            with self.assertRaisesRegex(ValueError, "changed"):
                lab.verify(out)
            files = json.loads((out / "files.json").read_bytes())
            files["result.json"] = hashlib.sha256(destination.read_bytes()).hexdigest()
            lab.dump(out / "files.json", files)
            with self.assertRaisesRegex(ValueError, "recomputation"):
                lab.verify(out)

    def test_collision_box(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp) / "car"
            summary = lab.build(folder)
            obj = (folder / "collision.obj").read_text(encoding="utf-8").splitlines()
            self.assertEqual(obj[0], "mtllib collision.mtl")
            self.assertTrue((folder / "collision.mtl").is_file())
            vertices = [
                list(map(float, row.split()[1:])) for row in obj if row.startswith("v ")
            ]
            faces = [
                [int(i) - 1 for i in row.split()[1:]]
                for row in obj
                if row.startswith("f ")
            ]
            self.assertEqual((len(vertices), len(faces)), (8, 12))
            bounds = [value for dim in zip(*vertices) for value in (min(dim), max(dim))]
            for value, declared in zip(bounds, summary["verified_bounds"]):
                self.assertAlmostEqual(value, declared, places=6)
            # Divergence theorem with x flux. Only faces perpendicular to x contribute.
            signed = 0
            for i, j, k in faces:
                a, b, c = vertices[i], vertices[j], vertices[k]
                signed += (
                    a[0]
                    * ((b[1] - a[1]) * (c[2] - a[2]) - (c[1] - a[1]) * (b[2] - a[2]))
                    / 2
                )
            self.assertAlmostEqual(signed, 4.4 * 1.9 * 1.15, places=8)


if __name__ == "__main__":
    unittest.main()
