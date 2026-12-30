# buffers.py -- GLB2 export verification vs source model. Stdlib only, Python 3.10.
import math
import struct

_MAGIC, _JSON, _BIN = 0x46546C67, 0x4E4F534A, 0x004E4942
_TOL = 2e-6
_IDX_FMT = {5121: "B", 5123: "H", 5125: "I"}
_IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]


def _err(msg):
    raise ValueError("verify_buffers: " + msg)


def _bin_chunk(blob):
    if len(blob) < 12:
        _err("truncated GLB header")
    magic, version, length = struct.unpack_from("<III", blob, 0)
    if magic != _MAGIC:
        _err("bad magic")
    if version != 2:
        _err("not GLB version 2")
    if length != len(blob):
        _err("GLB header length mismatch")
    off, chunks = 12, []
    while off < len(blob):
        if len(blob) - off < 8:
            _err("truncated chunk header")
        clen, ctype = struct.unpack_from("<II", blob, off)
        if clen > len(blob) - off - 8:
            _err("truncated chunk data")
        chunks.append((ctype, blob[off + 8 : off + 8 + clen]))
        off += 8 + clen
    if len(chunks) != 2 or chunks[0][0] != _JSON or chunks[1][0] != _BIN:
        _err("expected exactly one JSON chunk then one BIN chunk")
    return chunks[1][1]


def _accessor(doc, ai, expect):
    accs = doc.get("accessors") or []
    if not isinstance(ai, int) or not 0 <= ai < len(accs):
        _err("accessor index out of range")
    a = accs[ai]
    if a.get("type") != expect or a.get("normalized") or "sparse" in a:
        _err("unexpected accessor (type/normalized/sparse)")
    return a


def _span(doc, data, acc, esize):
    views = doc.get("bufferViews") or []
    vi = acc.get("bufferView")
    if not isinstance(vi, int) or not 0 <= vi < len(views):
        _err("bufferView index out of range")
    v = views[vi]
    if v.get("buffer") != 0:
        _err("bufferView references non-BIN buffer")
    stride = v.get("byteStride") or esize
    if not isinstance(stride, int) or stride < esize:
        _err("invalid byteStride")
    if not isinstance(v.get("byteLength"), int) or v["byteLength"] < esize:
        _err("invalid bufferView byteLength")
    n = acc.get("count")
    if not isinstance(n, int) or n < 0:
        _err("invalid accessor count")
    base, offset = v.get("byteOffset", 0), acc.get("byteOffset", 0)
    if any(type(value) is not int or value < 0 for value in (base, offset)):
        _err("invalid byte offset")
    start = base + offset
    end = start + (n - 1) * stride + esize
    if n == 0 or end > min(len(data), base + v["byteLength"]):
        _err("truncated bufferView/accessor range")
    return start, stride, n


def _indices(doc, data, ai):
    acc = _accessor(doc, ai, "SCALAR")
    fmt = _IDX_FMT.get(acc.get("componentType"))
    if fmt is None:
        _err("index componentType must be uint8/16/32")
    start, stride, n = _span(doc, data, acc, struct.calcsize("<" + fmt))
    return [
        struct.unpack_from("<" + fmt, data, start + i * stride)[0] for i in range(n)
    ]


def _positions(doc, data, ai):
    acc = _accessor(doc, ai, "VEC3")
    if acc.get("componentType") != 5126:
        _err("positions must be float32; quantization unsupported")
    start, stride, n = _span(doc, data, acc, 12)
    pos = [struct.unpack_from("<3f", data, start + i * stride) for i in range(n)]
    for label, fn in (("min", min), ("max", max)):
        bound = acc.get(label)
        if (
            not isinstance(bound, list)
            or len(bound) != 3
            or any(
                not isinstance(v, (float, int))
                or not math.isfinite(v)
                or abs(v - fn(axis)) > _TOL
                for v, axis in zip(bound, zip(*pos))
            )
        ):
            _err("incorrect POSITION bounds")
    return pos


def _identity_node(node):
    if node.get("matrix", _IDENTITY) != _IDENTITY:
        _err("unexpected node matrix (transforms must be identity)")
    if node.get("translation", [0, 0, 0]) != [0, 0, 0]:
        _err("unexpected node translation")
    if node.get("rotation", [0, 0, 0, 1]) != [0, 0, 0, 1]:
        _err("unexpected node rotation")
    if node.get("scale", [1, 1, 1]) != [1, 1, 1]:
        _err("unexpected node scale")


def verify_buffers(doc, blob, model):
    """Return count of checked triangles; raise ValueError on first inconsistency."""
    if (
        not isinstance(doc, dict)
        or not isinstance(blob, (bytes, bytearray))
        or not isinstance(model, dict)
    ):
        _err("doc dict, blob bytes, model dict required")
    data = _bin_chunk(bytes(blob))
    bufs = doc.get("buffers") or []
    if len(bufs) != 1 or "uri" in bufs[0]:
        _err("exactly one embedded (no-uri) buffer required")
    blen = bufs[0].get("byteLength")
    if not isinstance(blen, int) or blen < 0:
        _err("invalid buffer byteLength")
    if blen > len(data):
        _err("buffer byteLength exceeds BIN chunk")
    if (
        max(
            (
                v.get("byteOffset", 0) + v.get("byteLength", 0)
                for v in doc.get("bufferViews") or []
                if v.get("buffer") == 0
            ),
            default=0,
        )
        > blen
    ):
        _err("buffer byteLength too small for referenced bufferViews")
    if doc.get("extensionsRequired") or set(doc.get("extensionsUsed") or []) - {
        "KHR_materials_emissive_strength"
    }:
        _err("glTF extensions unsupported (no quantization)")
    parts = model.get("parts") or []
    meshes = doc.get("meshes") or []
    mnames = [m.get("name") for m in meshes]
    pnames = [p.get("name") for p in parts]
    if (
        len(set(mnames)) != len(mnames)
        or not all(isinstance(n, str) for n in mnames)
        or sorted(map(str, mnames)) != sorted(map(str, pnames))
    ):
        _err("mesh names must uniquely equal part names")
    by_name = {m["name"]: m for m in meshes}
    nodes = doc.get("nodes") or []
    scenes, active = doc.get("scenes") or [], doc.get("scene")
    if type(active) is not int or not 0 <= active < len(scenes):
        _err("missing active scene")
    roots = scenes[active].get("nodes", [])
    if sorted(roots) != list(range(len(nodes))) or len(nodes) != len(meshes):
        _err("expected every mesh node exactly once in the active scene")
    for node in nodes:
        mi = node.get("mesh")
        if (
            node.get("children")
            or type(mi) is not int
            or not 0 <= mi < len(meshes)
            or node.get("name") != mnames[mi]
        ):
            _err("unexpected hierarchy or mesh binding")
        _identity_node(node)
    checked = 0
    for part in parts:
        faces = part.get("faces") or []
        seen = 0
        for prim in by_name[part["name"]].get("primitives") or []:
            if prim.get("mode", 4) != 4:
                _err("only TRIANGLES (mode 4) supported")
            if prim.get("extensions") or prim.get("targets"):
                _err("unexpected primitive extensions/morph targets")
            attrs = prim.get("attributes") or {}
            ia, pa = prim.get("indices"), attrs.get("POSITION")
            if ia is None or pa is None:
                _err("indexed triangles with POSITION required")
            idx = _indices(doc, data, ia)
            if len(idx) % 3:
                _err("index count not multiple of 3")
            pos = _positions(doc, data, pa)
            for i in idx:
                if i >= len(pos):
                    _err("index %d out of range (%d vertices)" % (i, len(pos)))
            for t in range(0, len(idx), 3):
                if seen >= len(faces):
                    _err("mesh has more triangles than model faces")
                face = faces[seen]
                for c in range(3):
                    gx, gy, gz = pos[idx[t + c]]
                    if not (
                        math.isfinite(gx) and math.isfinite(gy) and math.isfinite(gz)
                    ):
                        _err("non-finite position at triangle %d corner %d" % (seen, c))
                    vi = face[c]
                    if not isinstance(vi, int) or not 0 <= vi < len(part["vertices"]):
                        _err(
                            "face %d corner %d vertex %r not registered in part %r"
                            % (seen, c, vi, part["name"])
                        )
                    ex, ey, ez = part["vertices"][
                        vi
                    ]  # Y-up: model (x,y,z) -> glTF (x, z, -y)
                    if (
                        not all(math.isfinite(v) for v in (ex, ey, ez))
                        or abs(gx - ex) > _TOL
                        or abs(gy - ez) > _TOL
                        or abs(gz + ey) > _TOL
                    ):
                        _err(
                            "triangle %d corner %d mismatch in part %r"
                            % (seen, c, part["name"])
                        )
                seen += 1
        if seen != len(faces):
            _err("mesh has fewer triangles than model faces")
        checked += seen
    return checked
