import copy
import json
import struct
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build


class BuildTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        self.p = mock.patch.object(
            build, "load_template", return_value="<main>__PARTS__</main>"
        )
        self.p.start()

    def tearDown(self):
        self.p.stop()
        self.tmp.cleanup()

    def test_valid_fixture_and_outputs(self):
        ps = build.parts()
        self.assertGreater(build.verify(ps, (4.4, 1.9, 1.3))["hull_signed_volume"], 0)
        out = self.root / "new"
        summary = build.build(out)
        self.assertEqual(summary["parts"], len(ps))
        for name in (
            "geometry.json",
            "envelope.stl",
            "display.obj",
            "display.mtl",
            "collision.obj",
            "model.json",
            "index.html",
        ):
            self.assertTrue((out / name).exists())
        model = json.loads((out / "model.json").read_text())
        self.assertEqual(model["dims"], [4.4, 1.9, 1.3])
        html = (out / "index.html").read_text()
        self.assertNotIn("__PARTS__", html)
        self.assertEqual(json.loads(html[6:-7]), model)
        obj = (out / "display.obj").read_text().splitlines()
        self.assertTrue(any(line.startswith("o ") for line in obj))
        self.assertTrue(
            any(
                line.startswith("f ") and all(int(x) >= 1 for x in line[2:].split())
                for line in obj
            )
        )

    def test_refuses_existing_dir_and_bad_dims(self):
        existing = self.root / "exists"
        existing.mkdir()
        with self.assertRaises(FileExistsError):
            build.build(existing)
        with self.assertRaises(ValueError):
            build.parts(-1, 2, 1)
        with self.assertRaises(ValueError):
            build.parts(float("nan"), 2, 1)

    def test_stl_binary_count_and_bounds(self):
        out = self.root / "stl"
        build.build(out)
        data = (out / "envelope.stl").read_bytes()
        count = struct.unpack_from("<I", data, 80)[0]
        self.assertEqual(count, len(build.parts()[0]["faces"]))
        self.assertEqual(len(data), 84 + 50 * count)
        coords = []
        for i in range(count):
            vals = struct.unpack_from("<12fH", data, 84 + 50 * i)
            coords.extend(vals[3:12][j : j + 3] for j in (0, 3, 6))
        xs, ys, zs = zip(*coords)
        self.assertAlmostEqual(min(xs), -2.2)
        self.assertAlmostEqual(max(xs), 2.2)
        self.assertAlmostEqual(min(ys), -0.95)
        self.assertAlmostEqual(max(ys), 0.95)
        self.assertAlmostEqual(min(zs), 0.15)
        self.assertAlmostEqual(max(zs), 1.3)

    def test_open_reversed_and_collapsed_fail(self):
        base = build.parts()
        opened = copy.deepcopy(base)
        opened[0]["faces"].pop()
        with self.assertRaises(ValueError):
            build.verify(opened)
        reversed_ps = copy.deepcopy(base)
        a, b, c = reversed_ps[0]["faces"][0]
        reversed_ps[0]["faces"][0] = [a, c, b]
        with self.assertRaises(ValueError):
            build.verify(reversed_ps)
        collapsed = copy.deepcopy(base)
        collapsed[0]["faces"][0] = (0, 1, 1)
        with self.assertRaises(ValueError):
            build.verify(collapsed)

    def test_cli_error_stderr_nonzero(self):
        code = (
            "import sys; sys.path.insert(0, %r); import build; sys.exit(build.main(['--out', %r, '--length', '-2']))"
            % (str(Path(build.__file__).resolve().parent), str(self.root / "bad"))
        )
        proc = subprocess.run(
            [sys.executable, "-c", code], capture_output=True, text=True, timeout=10
        )
        self.assertNotEqual(proc.returncode, 0)
        self.assertTrue(proc.stderr.strip())


if __name__ == "__main__":
    unittest.main()
