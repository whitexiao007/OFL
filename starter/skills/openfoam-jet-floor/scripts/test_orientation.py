import re
import unittest

from slot_case import _block_mesh_dict


def sub(a, b):
    return tuple(x - y for x, y in zip(a, b))


def cross(a, b):
    return (
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    )


def dot(a, b):
    return sum(x * y for x, y in zip(a, b))


def check_outward(face, verts, inside):
    p = [verts[i] for i in face]
    n = cross(sub(p[1], p[0]), sub(p[2], p[0]))
    centroid = tuple(sum(q[j] for q in p) / 4 for j in range(3))
    if abs(dot(n, sub(p[3], p[0]))) > 1e-15:
        raise AssertionError("non-planar boundary face")
    if dot(n, sub(centroid, inside)) <= 0:
        raise AssertionError(f"inward face {face}")


class OrientationTest(unittest.TestCase):
    def test_mesh_orientation(self):
        text = _block_mesh_dict(80)
        vsec = re.search(r"vertices\s*\(\n(.*?)\n\);", text, re.S).group(1)
        verts = [tuple(map(float, p.split())) for p in re.findall(r"\(([^)]+)\)", vsec)]
        self.assertEqual(len(verts), 16)
        hexes = [
            tuple(map(int, h.split())) for h in re.findall(r"hex \(([^)]+)\)", text)
        ]
        self.assertEqual(len(hexes), 3)
        for h in hexes:
            p = [verts[i] for i in h]
            self.assertGreater(
                dot(sub(p[1], p[0]), cross(sub(p[3], p[0]), sub(p[4], p[0]))), 0
            )
        bsec = text.split("boundary\n(", 1)[1].split("mergePatchPairs", 1)[0]
        faces = [
            tuple(map(int, f.split()))
            for f in re.findall(r"\((\d+ \d+ \d+ \d+)\)", bsec)
        ]
        self.assertEqual(len(faces), 14)
        inside = (0.0, 0.01, 0.005)
        for f in faces:
            check_outward(f, verts, inside)
        with self.assertRaises(AssertionError):
            check_outward(tuple(reversed(faces[0])), verts, inside)


if __name__ == "__main__":
    unittest.main()
