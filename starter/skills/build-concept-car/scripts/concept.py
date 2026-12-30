import math

AXES = "SI metres, Z up, +X nose, +Y left"
BASE_Z = 0.15


def _profile(t, knots):
    if t <= knots[0][0]:
        return knots[0][1]
    for (a, va), (b, vb) in zip(knots, knots[1:]):
        if t <= b:
            q = (t - a) / (b - a)

            # Shape-preserving cubic Hermite interpolation across fairing stations.
            def slope(index):
                if index == 0 or index == len(knots) - 1:
                    return 0.0
                (u, l), (v, m), (w, n) = knots[index - 1 : index + 2]
                dl, dr = (m - l) / (v - u), (n - m) / (w - v)
                return 2 * dl * dr / (dl + dr) if dl * dr > 0 else 0.0

            k = knots.index((a, va))
            tangent = ((1 - q) * slope(k) - q * slope(k + 1)) * (b - a)
            return va + (vb - va) * q * q * (3 - 2 * q) + q * (1 - q) * tangent
    return knots[-1][1]


def _loft(rings, caps=True):
    n = len(rings[0])
    verts = [p for ring in rings for p in ring]
    faces = []
    for i in range(len(rings) - 1):
        for j in range(n):
            k = (j + 1) % n
            a, b = i * n + j, i * n + k
            c, d = (i + 1) * n + k, (i + 1) * n + j
            faces.extend(((a, c, b), (a, d, c)))
    if caps:
        first = len(verts)
        verts.append(tuple(sum(p[k] for p in rings[0]) / n for k in range(3)))
        last = len(verts)
        verts.append(tuple(sum(p[k] for p in rings[-1]) / n for k in range(3)))
        base = (len(rings) - 1) * n
        for j in range(n):
            k = (j + 1) % n
            faces.extend(((first, j, k), (last, base + k, base + j)))
    return verts, faces


def _part(name, color, mesh):
    return {
        "name": name,
        "color": color,
        "vertices": list(mesh[0]),
        "faces": list(mesh[1]),
    }


def _box(name, color, x0, x1, y0, y1, z0, z1):
    ya, yb = sorted((y0, y1))
    v = [
        (x0, ya, z0),
        (x1, ya, z0),
        (x1, yb, z0),
        (x0, yb, z0),
        (x0, ya, z1),
        (x1, ya, z1),
        (x1, yb, z1),
        (x0, yb, z1),
    ]
    f = [
        (0, 2, 1),
        (0, 3, 2),
        (4, 5, 6),
        (4, 6, 7),
        (0, 1, 5),
        (0, 5, 4),
        (1, 2, 6),
        (1, 6, 5),
        (2, 3, 7),
        (2, 7, 6),
        (3, 0, 4),
        (3, 4, 7),
    ]
    return _part(name, color, (v, f))


def _cylinder(name, color, p0, p1, r0, r1=None, n=32):
    r1 = r0 if r1 is None else r1
    axis = tuple(p1[k] - p0[k] for k in range(3))
    length = math.sqrt(sum(c * c for c in axis))
    w = tuple(c / length for c in axis)
    ref = (0.0, 0.0, 1.0) if abs(w[2]) < 0.9 else (1.0, 0.0, 0.0)
    u = (
        ref[1] * w[2] - ref[2] * w[1],
        ref[2] * w[0] - ref[0] * w[2],
        ref[0] * w[1] - ref[1] * w[0],
    )
    ul = math.sqrt(sum(c * c for c in u))
    u = tuple(c / ul for c in u)
    v = (
        w[1] * u[2] - w[2] * u[1],
        w[2] * u[0] - w[0] * u[2],
        w[0] * u[1] - w[1] * u[0],
    )
    verts = []
    for p, r in ((p0, r0), (p1, r1)):
        for j in range(n):
            a = 2.0 * math.pi * j / n
            ca, sa = math.cos(a) * r, math.sin(a) * r
            verts.append(tuple(p[k] + ca * u[k] + sa * v[k] for k in range(3)))
    faces = []
    for j in range(n):
        k = (j + 1) % n
        faces.extend(((j, k, n + k), (j, n + k, n + j)))
    c0 = len(verts)
    verts.append(tuple(p0))
    c1 = len(verts)
    verts.append(tuple(p1))
    for j in range(n):
        k = (j + 1) % n
        faces.extend(((c0, k, j), (c1, n + j, n + k)))
    return _part(name, color, (verts, faces))


WK = [
    (0.0, 0.78),
    (0.1, 0.93),
    (0.24, 1.0),
    (0.3, 1.0),
    (0.5, 0.96),
    (0.7, 1.0),
    (0.76, 1.0),
    (0.9, 0.88),
    (1.0, 0.72),
]
FK = [
    (0.0, 0.57),
    (0.123, 0.71),
    (0.245, 0.72),
    (0.4, 0.98),
    (0.455, 1.0),
    (0.53, 0.985),
    (0.63, 0.79),
    (0.735, 0.60),
    (0.82, 0.585),
    (1.0, 0.382),
]


def _ring_controls(t, hw, top):
    s = top - BASE_Z
    rw = hw * 0.62
    zb = BASE_Z + 0.34 * s
    zs = BASE_Z + min(0.80 * s, 0.592)
    zc = min(top - 0.004, zs + (top - zs) * 0.86)
    return [
        (-0.94 * hw, zb),
        (-hw, zs),
        (-rw, zc),
        (-0.45 * rw, top),
        (0.45 * rw, top),
        (rw, zc),
        (hw, zs),
        (0.94 * hw, zb),
        (0.88 * hw, BASE_Z),
        (0.3 * hw, BASE_Z),
        (-0.3 * hw, BASE_Z),
        (-0.88 * hw, BASE_Z),
    ]


def _smooth_ring(ctrl, hw, top, sub=3):
    n = len(ctrl)
    pts = []
    for i in range(n):
        p0, p1, p2, p3 = (ctrl[(i + d) % n] for d in (-1, 0, 1, 2))
        for s in range(sub):
            t = s / sub
            t2, t3 = t * t, t * t * t
            vals = []
            for k in (0, 1):
                vals.append(
                    0.5
                    * (
                        (2 * p1[k])
                        + (-p0[k] + p2[k]) * t
                        + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2
                        + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3
                    )
                )
            pts.append(vals)
    ymax = max(abs(p[0]) for p in pts)
    zmin = min(p[1] for p in pts)
    zmax = max(p[1] for p in pts)
    out = []
    for y, z in pts:
        yy = y * hw / ymax
        zz = BASE_Z + (z - zmin) * (top - BASE_Z) / (zmax - zmin)
        out.append((yy, zz))
    return out


def _hull_stations(length, width, height):
    ts = sorted(
        set([i / 32.0 for i in range(33)] + [t for t, _ in WK] + [t for t, _ in FK])
    )
    half = length * 0.5
    span = height - BASE_Z
    data = []
    for t in ts:
        hw = width * 0.5 * _profile(t, WK)
        top = BASE_Z + span * _profile(t, FK)
        yz = _smooth_ring(_ring_controls(t, hw, top), hw, top)
        # Sweep the nose corners back whilst preserving each ring's indexing.
        edge = max(0, min(1, (t - 0.85) / 0.15))
        inset = [
            edge * (0.115 * (y / hw) ** 2 + 0.052 * ((z - 0.33) / 0.35) ** 2)
            for y, z in yz
        ]
        lead = min(inset)
        ring = [
            (-half + length * t - inset[i] + lead, y, z) for i, (y, z) in enumerate(yz)
        ]
        data.append((t, ring, top, hw))
    return data


def _canopy_rings(data, height):
    chosen = [d for d in data if 0.245 <= d[0] <= 0.735]
    rings = []
    for t, ring, top, hw in chosen:
        arc = [(y * 1.004, z + 0.0025) for _, y, z in ring[3:19]]
        ya, za = arc[-1]
        yb, zb = arc[0]
        bottom = []
        for s in range(1, 8):
            q = s / 8.0
            y = ya + (yb - ya) * q
            z = za + (zb - za) * q - 0.09 * math.sin(math.pi * q)
            bottom.append((y, z))
        yz = arc + bottom
        x = ring[0][0]
        rings.append([(x, y, z) for y, z in yz])
    return rings


def _hull(length, width, height):
    data = _hull_stations(length, width, height)
    m = _loft([d[1] for d in data])
    return _part("hull", "#c1121f", m), data


def parts(length=4.4, width=1.90, height=1.30):
    values = []
    for v in (length, width, height):
        if isinstance(v, bool) or not isinstance(v, (int, float)):
            raise ValueError("dimensions must be real finite metres")
        try:
            v = float(v)
        except (TypeError, ValueError) as exc:
            raise ValueError("dimensions must be real finite metres") from exc
        if not math.isfinite(v):
            raise ValueError("dimensions must be finite")
        values.append(v)
    length, width, height = values
    if not (4.0 <= length <= 5.0 and 1.7 <= width <= 2.1 and 1.15 <= height <= 1.5):
        raise ValueError("dimensions outside supported envelope")
    hull, data = _hull(length, width, height)
    out = [hull]
    half = length * 0.5
    glass = _part("cabin_glass", "#1d3446", _loft(_canopy_rings(data, height)))
    out.append(glass)
    # Dark sill and diffuser carry the nose and anchor the cosmetic exhausts.
    out.append(
        _box(
            "diffuser", "#17212c", -half - 0.012, -half + 0.17, -0.56, 0.56, 0.14, 0.225
        )
    )
    out.append(
        _box(
            "lower_grille",
            "#141d27",
            half - 0.09,
            half + 0.006,
            -0.405,
            0.405,
            0.21,
            0.31,
        )
    )
    out.append(
        _box("lip", "#1f2d35", half - 0.17, half + 0.008, -0.535, 0.535, 0.137, 0.185)
    )
    for j in range(-3, 4):
        out.append(
            _box(
                "fin" + str(j + 3),
                "#344656",
                half - 0.03,
                half + 0.012,
                j * 0.107 - 0.004,
                j * 0.107 + 0.004,
                0.21,
                0.31,
            )
        )
    # A slender divider across the continuous glass surface.
    chosen = [d for d in data if 0.48 <= d[0] <= 0.58]
    band = [
        [(x, y * 1.009, z + 0.007) for x, y, z in r[3:19]] for _, r, _, _ in chosen[:2]
    ]
    for ring in band:
        ring.extend([(x, y * 0.98, z - 0.024) for x, y, z in reversed(ring.copy())])
    # A flat strip follows the arch as separate closed edged segments.
    for i in range(15):
        strips = [[r[i], r[i + 1], r[30 - i], r[31 - i]] for r in band]
        out.append(_part("brace" + str(i), "#142333", _loft(strips)))
    for sx, xtag in ((-1, "rear"), (1, "front")):
        for sy, stag in ((1, "left"), (-1, "right")):
            x = sx * half * 0.64
            yc, zc = sy * (width * 0.5 - 0.106), 0.33
            tire = _cylinder(
                "t", "#17191d", (x, yc - 0.12, zc), (x, yc + 0.12, zc), 0.33, n=36
            )
            out.append(
                _part(
                    "wheel_" + stag + "_" + xtag,
                    "#17191d",
                    (tire["vertices"], tire["faces"]),
                )
            )
            yout = yc + sy * 0.12
            hm = _cylinder(
                "h",
                "#c7cbd1",
                (x, yout, zc),
                (x, yout + sy * 0.032, zc),
                0.21,
                0.19,
                n=24,
            )
            hm["name"], hm["color"] = "disc_" + stag + "_" + xtag, "#282c34"
            out.append(hm)
            ysp = yout + sy * 0.026
            for s in range(6):
                a = math.pi * s / 3.0 + math.pi / 6.0
                p0 = (x + 0.05 * math.cos(a), ysp, zc + 0.05 * math.sin(a))
                p1 = (x + 0.185 * math.cos(a), ysp, zc + 0.185 * math.sin(a))
                sp = _cylinder("s", "#c7cbd1", p0, p1, 0.018, n=8)
                sp["name"] = f"spoke_{stag}_{xtag}_{s}"
                out.append(sp)
            hc = _cylinder(
                "c",
                "#d5a72f",
                (x, yout + sy * 0.025, zc),
                (x, yout + sy * 0.052, zc),
                0.068,
                n=18,
            )
            out.append(
                _part(
                    "hubcap_" + stag + "_" + xtag,
                    "#d5a72f",
                    (hc["vertices"], hc["faces"]),
                )
            )
    for sy, tag in ((1, "left"), (-1, "right")):
        out.append(
            _box(
                "sill_" + tag,
                "#20242b",
                -half * 0.5,
                half * 0.5,
                sy * width * 0.4,
                sy * width * 0.505,
                0.15,
                0.2,
            )
        )
        out.append(
            _box(
                "gold_blade_" + tag,
                "#d5a72f",
                -half * 0.44,
                half * 0.38,
                sy * width * 0.4,
                sy * width * 0.49,
                0.2,
                0.214,
            )
        )
        xi = -half + length * 0.31
        hwi = width * 0.5 * _profile(0.31, WK)
        out.append(
            _box(
                "intake_" + tag,
                "#14161a",
                xi - 0.14,
                xi + 0.14,
                sy * hwi * 0.86,
                sy * (hwi + 0.012),
                0.26,
                0.36,
            )
        )
        out.append(
            _cylinder(
                "lamp_front_" + tag,
                "#dcf6ff",
                (half - 0.003, sy * width * 0.115, 0.408),
                (half - 0.095, sy * width * 0.30, 0.485),
                0.017,
                0.022,
                n=10,
            )
        )
        out.append(
            _box(
                "vent_" + tag,
                "#1f2531",
                half - 0.183,
                half - 0.026,
                sy * width * 0.247 - 0.077,
                sy * width * 0.247 + 0.077,
                0.205,
                0.307,
            )
        )
        out.append(
            _box(
                "lamp_rear_" + tag,
                "#c92736",
                -half - 0.012,
                -half + 0.07,
                sy * width * 0.24 - 0.12,
                sy * width * 0.24 + 0.12,
                BASE_Z + 0.42,
                BASE_Z + 0.458,
            )
        )
    jets = []
    for i, (xf, yf) in enumerate(
        ((-0.32, -0.25), (-0.32, 0.25), (0.32, -0.25), (0.32, 0.25)), 1
    ):
        jets.append(
            (
                "lift%d" % i,
                (length * xf, width * yf, BASE_Z + 0.03),
                (length * xf, width * yf, BASE_Z - 0.065),
            )
        )
    for i, yf in enumerate((-0.27, -0.1, 0.1, 0.27), 1):
        jets.append(
            (
                "aft%d" % i,
                (-half + 0.095, width * yf, BASE_Z + 0.2),
                (-half - 0.055, width * yf, BASE_Z + 0.2),
            )
        )
    tj = (0.1 + half) / length
    hws = width * 0.5 * _profile(tj, WK)
    jets.append(
        ("port", (0.1, hws * 0.85, BASE_Z + 0.2), (0.1, hws + 0.045, BASE_Z + 0.2))
    )
    jets.append(
        (
            "starboard",
            (0.1, -hws * 0.85, BASE_Z + 0.2),
            (0.1, -hws - 0.045, BASE_Z + 0.2),
        )
    )
    for name, a, b in jets:
        mouth = _cylinder(name, "#111318", a, b, 0.042, 0.056, n=16)
        out.append(mouth)

        edge = tuple(x + 0.92 * (y - x) for x, y in zip(a, b))
        out.append(_cylinder(name + "_rim", "#d5a72f", a, edge, 0.057, 0.074, n=24))
    return out
