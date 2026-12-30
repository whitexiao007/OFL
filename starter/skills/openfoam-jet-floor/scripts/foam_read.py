"""Reader for the fixed, ASCII, serial icoFoam tutorial. No dictionary evaluation."""

from pathlib import Path
import math
import re


def require(ok, message):
    if not ok:
        raise ValueError(message)


def numbers(text):
    a = [float(x) for x in text.replace("(", " ").replace(")", " ").split()]
    require(all(map(math.isfinite, a)), "non-finite field entry")
    return a


def data(text, key, n, components=1):
    found = re.search(r"\b" + key + r"\s+(uniform|nonuniform)\s+([^;]+);", text)
    require(found, "missing field " + key)
    mode, values = found.groups()
    if mode == "uniform":
        row = numbers(values)
        require(len(row) == components, "uniform field rank")
        return row * n
    m = re.fullmatch(r"List<(vector|scalar)>\s+(\d+)\s*\((.*)\)\s*", values, re.S)
    require(
        m and int(m[2]) == n and m[1] == ("vector" if components == 3 else "scalar"),
        "unexpected list class or count",
    )
    a = numbers(m[3])
    require(len(a) == n * components, "truncated field")
    return a


def patch(text, name):
    m = re.search(r"\b" + name + r"\s*\{([^{}]+)\}", text)
    require(m, "missing patch " + name)
    return m[1]


def field(folder, name, units):
    text = (folder / name).read_text(encoding="ascii")
    m = re.search(r"\bdimensions\s*\[(.*?)\]\s*;", text)
    require(m and numbers(m[1]) == units + [0] * 4, "wrong dimensions for " + name)
    return text


def grid(last, nx):
    """Map by actual cell centres, independent of processor or block order."""
    n = nx * (nx // 4)
    dx = 0.08 / nx
    c = data(field(last, "C", [0, 1, 0]), "internalField", n, 3)
    order = [None] * n
    for i in range(n):
        x, y, z = c[3 * i : 3 * i + 3]
        ix, iy = math.floor((x + 0.04) / dx), math.floor(y / dx)
        require(0 <= ix < nx and 0 <= iy < nx // 4, "centre outside grid")
        j = ix + nx * iy
        require(
            order[j] is None
            and abs(x + 0.04 - (ix + 0.5) * dx) < 1e-10
            and abs(y - (iy + 0.5) * dx) < 1e-10
            and abs(z - 0.005) < 1e-10,
            "unexpected, duplicate or offset centre",
        )
        order[j] = i
    return order


def extract(folder: Path, name: str, spec: dict):
    _, nx, dt, speed = next(case for case in spec["cases"] if case[0] == name)
    n = nx * (nx // 4)
    rho = spec["rho_kg_m3"]
    steps = round(spec["end_s"] / dt)
    mesh = (folder / "log.checkMesh").read_text()
    solver = (folder / "log.icoFoam").read_text()
    require(
        re.search(r"^\s*cells:\s+" + str(n) + r"\s*$", mesh, re.M)
        and "Mesh OK." in mesh,
        "failed mesh check",
    )
    require(
        solver.rstrip().endswith("End") and "FOAM FATAL" not in solver,
        "incomplete icoFoam log",
    )
    clock = [float(t) for t in re.findall(r"^Time = (\S+)", solver, re.M)]
    co = [
        float(c)
        for c in re.findall(r"^Courant Number mean: \S+ max: (\S+)", solver, re.M)
    ]
    require(
        len(clock) == steps == len(co)
        and all(abs(t - i * dt) < 1e-10 for i, t in enumerate(clock, 1)),
        "incomplete time sequence",
    )
    require(all(0 <= x <= spec["max_courant"] for x in co), "Courant check failed")
    order = grid(folder / f"{spec['end_s']:g}", nx)
    record = dict(
        nx=nx,
        dt=dt,
        speed=speed,
        cells=n,
        steps=steps,
        mesh_ok=True,
        max_co=max(co),
        frames=[],
    )
    velocity = []
    for j in range(1, 1 + round(spec["end_s"] / spec["write_s"])):
        t = round(spec["write_s"] * j, 9)
        d = folder / f"{t:g}"
        p = field(d, "p", [0, 2, -2])
        require(
            re.search(r"type\s+zeroGradient\s*;", patch(p, "floor")),
            "floor pressure BC",
        )
        kin = data(p, "internalField", n)
        # Zero normal gradient on a horizontal wall. Kinematic p multiplied by rho gives Pa.
        wall = [rho * kin[i] for i in order[:nx]]
        vel = field(d, "U", [0, 1, -1])
        values = data(vel, "internalField", n, 3)
        require(max(map(abs, values[2::3])) <= 1e-10, "unexpected out-of-plane flow")
        uv = [[values[3 * i], values[3 * i + 1]] for i in order]
        phi = field(d, "phi", [0, 3, -1])
        flux = {
            k: data(patch(phi, k), "value", count)
            for k, count in [
                ("inlet", nx // 8),
                ("sides", nx // 2),
                ("floor", nx),
                ("ceiling", nx * 7 // 8),
            ]
        }
        require(
            max(map(abs, flux["floor"] + flux["ceiling"])) < 1e-15,
            "flow through a wall",
        )
        record["frames"].append(
            dict(
                t_s=t,
                floor_Pa=wall,
                inlet_m3_s=math.fsum(flux["inlet"]),
                outlet_m3_s=math.fsum(flux["sides"]),
                max_speed_m_s=max(math.hypot(*v) for v in uv),
            )
        )
        if name == "reference":
            # Only the display copy is rounded, never the pressure or gate inputs.
            velocity.append([[round(x, 7), round(y, 7)] for x, y in uv])
    return record, velocity
