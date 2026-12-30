# test_buffers.py -- independent in-memory fixtures, no I/O, no network.
import json
import struct
import unittest

from buffers import verify_buffers

MAGIC, JSON_T, BIN_T = 0x46546C67, 0x4E4F534A, 0x004E4942
MODEL = {
    "parts": [
        {
            "name": "hull",
            "vertices": [[0, 0, 0], [1, 0, 0], [0, 1, 0]],
            "faces": [[0, 1, 2]],
        }
    ]
}
VERTS = [(0.0, 0.0, 0.0), (1.0, 0.0, 0.0), (0.0, 0.0, -1.0)]  # Y-up: (x, z, -y)


def _chunk(ctype, data):
    pad = (-len(data)) % 4
    return struct.pack("<II", len(data) + pad, ctype) + data + b"\x00" * pad


def make_glb(
    index_ct=5125,
    indices=(0, 1, 2),
    stride=None,
    corrupt=None,
    truncate=0,
    bad_transform=False,
):
    verts = list(VERTS)
    if corrupt is not None:  # corrupt=(vertex_index, dz) perturbs glTF z
        i, dz = corrupt
        x, y, z = verts[i]
        verts[i] = (x, y, z + dz)
    fmt = {5121: "<B", 5123: "<H", 5125: "<I"}[index_ct]
    idat = b"".join(struct.pack(fmt, i) for i in indices) + b"\x00" * (
        (-len(indices) * struct.calcsize(fmt)) % 4
    )
    pdat = b"".join(
        struct.pack("<3f", *v) + (b"\x00" * (stride - 12) if stride else b"")
        for v in verts
    )
    binc = idat + pdat + b"\x00" * 8  # trailing pad beyond buffer.byteLength is legal
    pv = {"buffer": 0, "byteOffset": len(idat), "byteLength": len(pdat)}
    if stride:
        pv["byteStride"] = stride
    doc = {
        "asset": {"version": "2.0"},
        "buffers": [{"byteLength": len(binc) - 8}],
        "bufferViews": [{"buffer": 0, "byteOffset": 0, "byteLength": len(idat)}, pv],
        "accessors": [
            {
                "bufferView": 0,
                "componentType": index_ct,
                "count": len(indices),
                "type": "SCALAR",
            },
            {"bufferView": 1, "componentType": 5126, "count": 3, "type": "VEC3"},
        ],
        "meshes": [
            {
                "name": "hull",
                "primitives": [
                    {"mode": 4, "indices": 0, "attributes": {"POSITION": 1}}
                ],
            }
        ],
        "nodes": [{"mesh": 0, "name": "hull"}]
        + ([{"translation": [1, 0, 0], "name": "bad"}] if bad_transform else []),
        "scenes": [{"nodes": [0]}],
        "scene": 0,
    }
    doc["accessors"][1].update(
        min=[min(axis) for axis in zip(*verts)], max=[max(axis) for axis in zip(*verts)]
    )
    jc, bc = _chunk(JSON_T, json.dumps(doc).encode()), _chunk(BIN_T, binc)
    glb = struct.pack("<III", MAGIC, 2, 12 + len(jc) + len(bc)) + jc + bc
    if truncate:
        glb = glb[:-truncate]
    return doc, glb, MODEL


class VerifyBuffersTests(unittest.TestCase):
    def test_valid_triangle_all_index_types(self):
        for ct in (5121, 5123, 5125):
            doc, glb, mdl = make_glb(index_ct=ct)
            self.assertEqual(verify_buffers(doc, glb, mdl), 1, "componentType=%d" % ct)

    def test_edge_within_tolerance_uint16_with_stride(self):
        doc, glb, mdl = make_glb(index_ct=5123, stride=16, corrupt=(2, 1.5e-6))
        self.assertEqual(verify_buffers(doc, glb, mdl), 1)

    def test_corrupted_vertex_beyond_tolerance(self):
        doc, glb, mdl = make_glb(corrupt=(2, 3e-6))
        with self.assertRaises(ValueError):
            verify_buffers(doc, glb, mdl)

    def test_index_overflow(self):
        doc, glb, mdl = make_glb(index_ct=5123, indices=(0, 2, 60000))
        with self.assertRaises(ValueError):
            verify_buffers(doc, glb, mdl)

    def test_truncated_binary(self):
        doc, glb, mdl = make_glb(truncate=9)
        with self.assertRaises(ValueError):
            verify_buffers(doc, glb, mdl)

    def test_unexpected_transform(self):
        doc, glb, mdl = make_glb(bad_transform=True)
        with self.assertRaises(ValueError):
            verify_buffers(doc, glb, mdl)

    def test_bad_mesh_name(self):
        doc, glb, mdl = make_glb()
        doc["meshes"][0]["name"] = "deck"
        with self.assertRaises(ValueError):
            verify_buffers(doc, glb, mdl)

    def test_nonfinite_position(self):
        doc, glb, mdl = make_glb(corrupt=(0, float("nan")))
        with self.assertRaises(ValueError):
            verify_buffers(doc, glb, mdl)

    def test_shrunk_view(self):
        doc, glb, mdl = make_glb(stride=16)
        for view in doc["bufferViews"]:
            view["byteLength"] -= 6
        with self.assertRaises(ValueError):
            verify_buffers(doc, glb, mdl)

    def test_wrong_bounds_or_empty_scene(self):
        for fault in ("bounds", "empty", "binding"):
            doc, glb, mdl = make_glb()
            if fault == "bounds":
                doc["accessors"][1]["max"] = [0, 0, 0]
            elif fault == "empty":
                doc["scenes"][0]["nodes"] = []
            else:
                doc["nodes"][0]["mesh"] = -1
            with self.assertRaises(ValueError):
                verify_buffers(doc, glb, mdl)

    def test_face_vertex_order_swapped(self):  # regression: registered order enforced
        mdl = {
            "parts": [
                {
                    "name": "hull",
                    "vertices": MODEL["parts"][0]["vertices"],
                    "faces": [[0, 2, 1]],
                }
            ]
        }
        doc, glb, _ = make_glb()
        with self.assertRaises(ValueError):
            verify_buffers(doc, glb, mdl)

    def test_face_vertex_index_out_of_range(self):
        mdl = json.loads(json.dumps(MODEL))
        mdl["parts"][0]["faces"][0] = [0, 1, 7]
        doc, glb, _ = make_glb()
        with self.assertRaises(ValueError):
            verify_buffers(doc, glb, mdl)

    def test_buffer_byte_length_too_small(self):
        doc, glb, mdl = make_glb()
        doc["buffers"][0]["byteLength"] -= 1
        with self.assertRaises(ValueError):
            verify_buffers(doc, glb, mdl)

    def test_blender_emissive_strength_extension_allowed(self):
        doc, glb, mdl = make_glb()
        doc["extensionsUsed"] = ["KHR_materials_emissive_strength"]
        doc["materials"] = [
            {
                "extensions": {
                    "KHR_materials_emissive_strength": {"emissiveStrength": 2.0}
                }
            }
        ]
        self.assertEqual(verify_buffers(doc, glb, mdl), 1)

    def test_other_or_required_extension_rejected(self):
        doc, glb, mdl = make_glb()
        doc["extensionsUsed"] = [
            "KHR_materials_emissive_strength",
            "EXT_meshopt_compression",
        ]
        with self.assertRaises(ValueError):
            verify_buffers(doc, glb, mdl)
        doc, glb, mdl = make_glb()
        doc["extensionsRequired"] = ["KHR_materials_emissive_strength"]
        with self.assertRaises(ValueError):
            verify_buffers(doc, glb, mdl)


if __name__ == "__main__":
    unittest.main()
