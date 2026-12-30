# check_glb.py — run: python3 check_glb.py model.json scene
import json, struct, sys
from buffers import verify_buffers


def parse_glb(data):
    if len(data) < 20:
        raise ValueError("truncated GLB header")
    magic, version, length = struct.unpack_from("<4sII", data, 0)
    if magic != b"glTF" or version != 2 or length != len(data):
        raise ValueError("bad GLB header/length")
    clen, ctype = struct.unpack_from("<II", data, 12)
    if ctype != 0x4E4F534A or 20 + clen > length:
        raise ValueError("bad/truncated JSON chunk")
    try:
        return json.loads(data[20 : 20 + clen].decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as e:
        raise ValueError("invalid JSON chunk") from e


def negative_checks():
    good = {"asset": {"version": "2.0"}}
    payload = json.dumps(good).encode()
    payload += b" " * (-len(payload) % 4)
    valid = (
        struct.pack("<4sII", b"glTF", 2, 20 + len(payload))
        + struct.pack("<II", len(payload), 0x4E4F534A)
        + payload
    )
    assert parse_glb(valid) == good
    cases = [b"not glb", valid[:15], valid[:-1], b"BAD!" + valid[4:]]
    for data in cases:
        try:
            parse_glb(data)
        except ValueError:
            pass
        else:
            raise AssertionError("negative GLB check accepted bad input")


def main():
    with open(sys.argv[1], encoding="utf-8") as f:
        model = json.load(f)
    with open(sys.argv[2] + "/concept.glb", "rb") as f:
        blob = f.read()
        doc = parse_glb(blob)
    if not __debug__:
        raise RuntimeError("Enable Python assertions for geometry checks")
    checked = verify_buffers(doc, blob, model)
    expected = {p["name"]: len(p["faces"]) for p in model["parts"]}
    meshes, nodes = doc.get("meshes", []), doc.get("nodes", [])
    assert len(meshes) == len(expected)
    assert checked == sum(expected.values())
    assert {m.get("name") for m in meshes} == set(expected)
    assert len(nodes) == len(expected)
    assert {n.get("name") for n in nodes} == set(expected)
    assert all("mesh" in n and "camera" not in n for n in nodes)
    mesh_ids = {i: m["name"] for i, m in enumerate(meshes)}
    assert all(mesh_ids[n["mesh"]] == n["name"] for n in nodes)
    for m in meshes:
        tris = 0
        for prim in m["primitives"]:
            assert prim.get("mode", 4) == 4
            count = doc["accessors"][prim["indices"]]["count"]
            assert count % 3 == 0
            tris += count // 3
        assert tris == expected[m["name"]], (m["name"], tris)
    assert not doc.get("cameras")
    assert not doc.get("extensions", {}).get("KHR_lights_punctual", {}).get("lights")
    assert "KHR_lights_punctual" not in doc.get("extensionsUsed", [])
    negative_checks()
    print("OK:", len(meshes), "meshes,", sum(expected.values()), "triangles")


if __name__ == "__main__":
    main()
