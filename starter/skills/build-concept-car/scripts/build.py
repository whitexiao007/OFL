import argparse
import json
import math
import struct
import sys
from pathlib import Path

from concept import parts, _box


def _valid_dims(length, width, height):
    vals = (length, width, height)
    if not all(
        isinstance(x, (int, float))
        and not isinstance(x, bool)
        and math.isfinite(x)
        and x > 0
        for x in vals
    ):
        raise ValueError("dimensions must be finite positive metres")
    if length <= 0.2 or width <= 0.2 or height <= 0.16:
        raise ValueError("dimensions too small")
    return [float(length), float(width), float(height)]


def _cross(a, b):
    return (
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    )


def verify(ps, dims=None):
    if not isinstance(ps, list) or not ps:
        raise ValueError("parts must be a non-empty list")
    names = set()
    total_t = 0
    for p in ps:
        name = p["name"]
        if (
            not isinstance(name, str)
            or not name.isascii()
            or not name.isidentifier()
            or name in names
        ):
            raise ValueError("bad or duplicate part name")
        names.add(name)
        vs = p["vertices"]
        fs = p["faces"]
        if not vs or not fs:
            raise ValueError("empty part")
        for v in vs:
            if len(v) != 3 or not all(
                isinstance(c, (int, float)) and math.isfinite(c) for c in v
            ):
                raise ValueError("non-finite vertex")
        edges = {}
        adj = {i: set() for i in range(len(vs))}
        vol = 0.0
        for t in fs:
            if len(t) != 3 or any(
                not isinstance(i, int) or isinstance(i, bool) or not 0 <= i < len(vs)
                for i in t
            ):
                raise ValueError("bad triangle index")
            a, b, c = (vs[i] for i in t)
            u = [b[k] - a[k] for k in range(3)]
            w = [c[k] - a[k] for k in range(3)]
            n = _cross(u, w)
            if math.sqrt(sum(x * x for x in n)) < 1e-10:
                raise ValueError("degenerate triangle")
            vol += (
                a[0] * (b[1] * c[2] - b[2] * c[1])
                - a[1] * (b[0] * c[2] - b[2] * c[0])
                + a[2] * (b[0] * c[1] - b[1] * c[0])
            ) / 6.0
            for s, d in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])):
                edges[(s, d)] = edges.get((s, d), 0) + 1
                adj[s].add(d)
                adj[d].add(s)
        for (s, d), cnt in edges.items():
            if cnt != 1 or edges.get((d, s)) != 1:
                raise ValueError("non-manifold or inconsistent winding")
        if vol <= 1e-9:
            raise ValueError("non-positive signed volume")
        seen = {0}
        stack = [0]
        while stack:
            for j in adj[stack.pop()]:
                if j not in seen:
                    seen.add(j)
                    stack.append(j)
        if len(seen) != len(vs):
            raise ValueError("disconnected part")
        total_t += len(fs)
        if name == "hull":
            hull_vol, hull_vs = vol, vs
    if ps[0]["name"] != "hull":
        raise ValueError("expected the hull first")
    outlets = {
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
    }
    if not outlets <= names:
        raise ValueError("missing outlet marker")
    xs, ys, zs = (
        [v[0] for v in hull_vs],
        [v[1] for v in hull_vs],
        [v[2] for v in hull_vs],
    )
    bounds = [min(xs), max(xs), min(ys), max(ys), min(zs), max(zs)]
    if dims is not None:
        l, w, h = dims
        want = [-l / 2, l / 2, -w / 2, w / 2, 0.15, h]
        if any(abs(a - b) > 1e-9 for a, b in zip(bounds, want)):
            raise ValueError("hull bounds mismatch")
    return {"hull_signed_volume": hull_vol, "hull_bounds": bounds, "triangles": total_t}


def load_template():
    p = Path(__file__).resolve().parent.parent / "assets" / "studio.template.html"
    text = p.read_text(encoding="utf-8")
    if text.count("__PARTS__") != 1:
        raise ValueError("template must contain exactly one __PARTS__ marker")
    return text


def _write_stl(path, hull):
    vs, fs = hull["vertices"], hull["faces"]
    with path.open("wb") as f:
        f.write(b"concept hull envelope metres".ljust(80, b"\0"))
        f.write(struct.pack("<I", len(fs)))
        for i0, i1, i2 in fs:
            a, b, c = vs[i0], vs[i1], vs[i2]
            n = _cross([b[k] - a[k] for k in range(3)], [c[k] - a[k] for k in range(3)])
            ln = math.sqrt(sum(x * x for x in n)) or 1.0
            f.write(struct.pack("<12fH", *[x / ln for x in n], *a, *b, *c, 0))


def _write_obj(path, ps):
    lines = ["mtllib " + path.stem + ".mtl"]
    off = 1
    for p in ps:
        lines.append("o " + p["name"])
        lines += ["v %.6f %.6f %.6f" % tuple(v) for v in p["vertices"]]
        mtl = p["name"]
        lines.append("usemtl " + mtl)
        lines += ["f %d %d %d" % (a + off, b + off, c + off) for a, b, c in p["faces"]]
        off += len(p["vertices"])
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def build(out: Path, dims=(4.4, 1.9, 1.3)):
    out = Path(out)
    l, w, h = _valid_dims(*dims)
    ps = parts(l, w, h)
    q = verify(ps, (l, w, h))
    hull = ps[0]
    template = load_template()
    if out.exists():
        raise FileExistsError(str(out))
    out.mkdir(parents=True, exist_ok=False)
    _write_stl(out / "envelope.stl", hull)
    _write_obj(out / "display.obj", ps)
    (out / "display.mtl").write_text(
        "\n".join(
            f"newmtl {p['name']}\nKd "
            + " ".join(
                "%.4f" % (int(p["color"][i : i + 2], 16) / 255) for i in (1, 3, 5)
            )
            for p in ps
        )
        + "\n",
        encoding="utf-8",
    )
    b = q["hull_bounds"]
    _write_obj(
        out / "collision.obj",
        [_box("collision", "#ffffff", b[0], b[1], b[2], b[3], max(0.15, b[4]), b[5])],
    )
    (out / "collision.mtl").write_text("newmtl collision\nKd 1 1 1\n", encoding="utf-8")
    payload = json.dumps(
        {"parts": ps, "dims": [l, w, h]}, separators=(",", ":")
    ).replace("<", "\\u003c")
    (out / "index.html").write_text(
        template.replace("__PARTS__", payload), encoding="utf-8"
    )
    (out / "model.json").write_text(payload, encoding="utf-8")
    summary = {
        "parts": len(ps),
        "hull_triangles": len(hull["faces"]),
        "triangles": q["triangles"],
        "hull_signed_volume": q["hull_signed_volume"],
        "verified_bounds": b,
        "assumptions": [
            "Original illustrative dimensions in metres",
            "Ten display markers without flow boundaries",
            "hull centered at x=0 y=0",
            "parts overlap intentionally",
        ],
        "frames": {
            "world": "+X nose, +Y left, +Z up, origin at ground centre projection",
            "stl": "metres, hull only",
        },
    }
    (out / "geometry.json").write_text(json.dumps(summary, indent=1), encoding="utf-8")
    return summary


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--length", type=float, default=4.4)
    ap.add_argument("--width", type=float, default=1.9)
    ap.add_argument("--height", type=float, default=1.3)
    a = ap.parse_args(argv)
    try:
        print(json.dumps(build(Path(a.out), (a.length, a.width, a.height)), indent=2))
    except Exception as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
