import math
import unittest
from collections import Counter
from concept import parts


class ConceptTests(unittest.TestCase):
    def check_part(self, p):
        self.assertRegex(p["color"], r"^#[0-9a-f]{6}$")
        self.assertTrue(p["name"].isascii() and p["name"].isidentifier())
        v, f = p["vertices"], p["faces"]
        self.assertTrue(v and f)
        for q in v:
            self.assertEqual(len(q), 3)
            self.assertTrue(all(math.isfinite(c) for c in q))
        edges = Counter()
        directed = set()
        vol = 0.0
        for face in f:
            self.assertEqual(len(face), 3)
            a, b, c = (v[i] for i in face)
            self.assertTrue(all(0 <= i < len(v) for i in face))
            ab = tuple(b[k] - a[k] for k in range(3))
            ac = tuple(c[k] - a[k] for k in range(3))
            cr = (
                ab[1] * ac[2] - ab[2] * ac[1],
                ab[2] * ac[0] - ab[0] * ac[2],
                ab[0] * ac[1] - ab[1] * ac[0],
            )
            self.assertGreater(math.sqrt(sum(x * x for x in cr)), 1e-11)
            vol += (
                sum(
                    a[k]
                    * (
                        b[(k + 1) % 3] * c[(k + 2) % 3]
                        - b[(k + 2) % 3] * c[(k + 1) % 3]
                    )
                    for k in range(3)
                )
                / 6.0
            )
            for u, w in ((face[0], face[1]), (face[1], face[2]), (face[2], face[0])):
                edges[tuple(sorted((u, w)))] += 1
                self.assertNotIn((u, w), directed)
                directed.add((u, w))
        self.assertTrue(all(n == 2 for n in edges.values()))
        self.assertGreater(vol, 1e-8)

    def check_model(self, dims):
        model = parts(*dims)
        names = [p["name"] for p in model]
        self.assertEqual(len(names), len(set(names)))
        self.assertEqual(names[0], "hull")
        for required in [
            "lift1",
            "lift2",
            "lift3",
            "lift4",
            "aft1",
            "aft2",
            "aft3",
            "aft4",
            "port",
            "starboard",
        ]:
            self.assertIn(required, names)
            self.assertIn(required + "_rim", names)
        wheels = [p for p in model if p["name"].startswith("wheel_")]
        self.assertEqual(len(wheels), 4)
        for wheel in wheels:
            self.assertAlmostEqual(min(q[2] for q in wheel["vertices"]), 0.0, places=7)
        self.assertLess(sum(len(p["faces"]) for p in model), 11000)
        for p in model:
            self.check_part(p)
        self.assertGreaterEqual(len(model[0]["faces"]), 200)
        v = model[0]["vertices"]
        for axis, expected in ((0, dims[0]), (1, dims[1]), (2, dims[2] - 0.15)):
            span = max(q[axis] for q in v) - min(q[axis] for q in v)
            self.assertAlmostEqual(span, expected, places=7)
        self.assertAlmostEqual(min(q[2] for q in v), 0.15, places=8)
        self.assertAlmostEqual(max(q[2] for q in v), dims[2], places=8)

    def test_sizes_and_fixtures(self):
        for dims in (
            (4.4, 1.9, 1.3),
            (4.0, 1.7, 1.15),
            (5.0, 2.1, 1.5),
            (4.81, 2.03, 1.42),
        ):
            self.check_model(dims)
        a, b = parts(), parts()
        a[0]["vertices"][0] = (999.0, 0.0, 0.0)
        self.assertNotEqual(a[0]["vertices"], b[0]["vertices"])

    def test_validation(self):
        for bad in (
            (3.99, 1.9, 1.3),
            (5.01, 1.9, 1.3),
            (4.4, 1.69, 1.3),
            (4.4, 2.11, 1.3),
            (4.4, 1.9, 1.14),
            (4.4, 1.9, 1.51),
            (float("nan"), 1.9, 1.3),
            (float("inf"), 1.9, 1.3),
            (1e300, 1.9, 1.3),
            (True, 1.9, 1.3),
        ):
            with self.assertRaises(ValueError):
                parts(*bad)


if __name__ == "__main__":
    unittest.main()
