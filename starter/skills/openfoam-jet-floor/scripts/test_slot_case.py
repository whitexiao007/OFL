"""Stdlib-only unittest suite for slot_case (tempfile only)."""

import re
import tempfile
import unittest
from pathlib import Path

import slot_case

FILES = {
    "0/U",
    "0/p",
    "constant/transportProperties",
    "system/controlDict",
    "system/blockMeshDict",
    "system/fvSchemes",
    "system/fvSolution",
}


class SlotCaseTest(unittest.TestCase):
    def build(self, nx, dt, speed):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name) / "case"
        slot_case.create(root, nx, dt, speed)
        return root

    def text(self, root, rel):
        return (root / rel).read_text()

    def test_full_tree_all_allowed_and_no_hash_directives(self):
        for tup in slot_case.ALLOWED:
            root = self.build(*tup)
            got = {
                p.relative_to(root).as_posix() for p in root.rglob("*") if p.is_file()
            }
            self.assertEqual(got, FILES)
            for rel in FILES:
                t = self.text(root, rel)
                self.assertTrue(t.startswith("FoamFile"))
                self.assertNotIn("#", t)

    def test_rejects_disallowed_before_writing(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        for tup in [
            (64, 0.001, 0.15),
            (80, 0.002, 0.15),
            (80, 0.001, 0.2),
            (80, 0.0005, 0.0),
            (128, 0.001, -0.15),
            (80, 0.0006, 0.15),
        ]:
            root = Path(tmp.name) / "x"
            with self.assertRaises(ValueError):
                slot_case.create(root, *tup)
            self.assertFalse(root.exists())

    def test_refuses_existing_root_unmodified(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name) / "case"
        root.mkdir()
        (root / "keep.txt").write_text("keep")
        with self.assertRaises(FileExistsError):
            slot_case.create(root, 80, 0.001, 0.15)
        self.assertEqual((root / "keep.txt").read_text(), "keep")
        self.assertFalse((root / "system").exists())

    def test_field_dictionary_invariants(self):
        root = self.build(80, 0.001, 0.15)
        u = self.text(root, "0/U")
        self.assertIn("dimensions      [0 1 -1 0 0 0 0];", u)
        self.assertIn("internalField   uniform (0 0 0);", u)
        self.assertIn("value           uniform (0 -0.15 0);", u)
        self.assertEqual(u.count("noSlip"), 2)
        self.assertEqual(u.count("empty"), 1)
        p = self.text(root, "0/p")
        self.assertIn("dimensions      [0 2 -2 0 0 0 0];", p)
        self.assertIn("value           uniform 0;", p)
        self.assertEqual(p.count("zeroGradient"), 3)
        self.assertEqual(p.count("empty"), 1)
        self.assertIn(
            "nu              [0 2 -1 0 0 0 0] 1.5e-05;",
            self.text(root, "constant/transportProperties"),
        )

    def test_mesh_counts_and_shared_vertices(self):
        b = self.text(self.build(128, 0.001, 0.15), "system/blockMeshDict")
        self.assertEqual(b.count("hex ("), 3)
        for cell in ("(56 32 1)", "(16 32 1)"):
            self.assertIn(cell, b)
        self.assertEqual(
            len(re.findall(r"\(\d+ \d+ \d+ \d+\)", b)), 14
        )  # boundary faces
        self.assertIn("hex (4 8 10 6 5 9 11 7)", b)  # conformal shared vertices
        self.assertIn("(-0.005 0 0.01)", b)  # slot edges
        self.assertIn("(0.04 0.02 0)", b)

    def test_write_schedule(self):
        c = self.text(self.build(80, 0.001, 0.15), "system/controlDict")
        self.assertIn("deltaT          0.001;", c)
        self.assertIn("writeInterval   30;", c)
        self.assertIn("endTime         0.36;", c)
        self.assertIn("writePrecision  11;", c)
        c = self.text(self.build(80, 0.0005, 0.15), "system/controlDict")
        self.assertIn("deltaT          0.0005;", c)
        self.assertIn("writeInterval   60;", c)

    def test_solver_settings(self):
        root = self.build(80, 0.001, 0.15)
        s = self.text(root, "system/fvSolution")
        self.assertIn("nCorrectors             2;", s)
        self.assertIn("nNonOrthogonalCorrectors 0;", s)
        self.assertIn("tolerance       1e-08;", s)
        self.assertIn("relTol          0;", s)
        self.assertIn("default         Euler;", self.text(root, "system/fvSchemes"))

    def test_edge_case_zero_speed_normalized(self):
        u = self.text(self.build(80, 0.001, 0.0), "0/U")
        self.assertIn("value           uniform (0 0 0);", u)  # no "-0" artifact
        self.assertNotIn("-0", u)


if __name__ == "__main__":
    unittest.main()
