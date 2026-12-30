"""slot_case.py -- original teaching-case generator for OpenFOAM.com v1912 icoFoam.

Scenario (2D, one cell in z): basin x in [-0.04, 0.04] m, y in [0, 0.02] m,
z in [0, 0.01] m. A 10 mm wide full-depth slot in the ceiling (|x| <= 0.005)
feeds fluid downward at `speed`; floor/ceiling are no-slip walls; left/right
ends are open (p = 0). Mesh: three conformal x-blocks (-0.04..-0.005,
-0.005..0.005, 0.005..0.04) sharing vertices; uniform square cells
(dx = dy = 0.02/ny), nz = 1, empty front/back planes.

Writes files only; runs nothing; stdlib only; no '#' directives.
"""

from pathlib import Path

__all__ = ["ALLOWED", "create"]

ALLOWED = {
    (80, 0.001, 0.0),
    (80, 0.001, 0.15),
    (128, 0.001, 0.15),
    (80, 0.0005, 0.15),
}

_NU = 1.5e-05
_END_TIME = 0.36
_WRITE_EVERY = 0.03
_XS = (-0.040, -0.005, 0.005, 0.040)
_Y0, _Y1, _Z1 = 0.0, 0.020, 0.010


def _foamfile(cls, location, obj):
    return (
        "FoamFile\n{\n    version     2.0;\n    format      ascii;\n"
        f'    class       {cls};\n    location    "{location}";\n'
        f"    object      {obj};\n}}\n\n"
    )


_FV_SCHEMES = (
    _foamfile("dictionary", "system", "fvSchemes")
    + "ddtSchemes\n{\n    default         Euler;\n}\n\n"
    + "gradSchemes\n{\n    default         Gauss linear;\n}\n\n"
    + "divSchemes\n{\n    default         none;\n    div(phi,U)      Gauss linear;\n}\n\n"
    + "laplacianSchemes\n{\n    default         Gauss linear corrected;\n}\n\n"
    + "interpolationSchemes\n{\n    default         linear;\n}\n\n"
    + "snGradSchemes\n{\n    default         corrected;\n}\n"
)

_FV_SOLUTION = (
    _foamfile("dictionary", "system", "fvSolution")
    + 'solvers\n{\n    "p|pFinal"\n    {\n        solver          PCG;\n'
    + "        preconditioner  DIC;\n        tolerance       1e-08;\n"
    + "        relTol          0;\n    }\n\n    U\n    {\n"
    + "        solver          smoothSolver;\n        smoother        symGaussSeidel;\n"
    + "        tolerance       1e-08;\n        relTol          0;\n    }\n}\n\n"
    + "PISO\n{\n    nCorrectors             2;\n"
    + "    nNonOrthogonalCorrectors 0;\n    pRefCell                 0;\n"
    + "    pRefValue                0;\n}\n"
)

_P_FIELD = (
    _foamfile("volScalarField", "0", "p")
    + "dimensions      [0 2 -2 0 0 0 0];\n\ninternalField   uniform 0;\n\nboundaryField\n{\n"
    + "    floor\n    {\n        type            zeroGradient;\n    }\n\n"
    + "    ceiling\n    {\n        type            zeroGradient;\n    }\n\n"
    + "    inlet\n    {\n        type            zeroGradient;\n    }\n\n"
    + "    sides\n    {\n        type            fixedValue;\n"
    + "        value           uniform 0;\n    }\n\n"
    + "    planar\n    {\n        type            empty;\n    }\n}\n"
)

_TRANSPORT = (
    _foamfile("dictionary", "constant", "transportProperties")
    + f"nu              [0 2 -1 0 0 0 0] {_NU:.1e};\n"
)


def _control_dict(dt, write_every):
    return (
        _foamfile("dictionary", "system", "controlDict")
        + "application     icoFoam;\n\nstartFrom       startTime;\n"
        + "startTime       0;\nstopAt          endTime;\n"
        + f"endTime         {_END_TIME};\ndeltaT          {dt};\n"
        + f"writeControl    timeStep;\nwriteInterval   {write_every};\n"
        + "purgeWrite      0;\nwriteFormat     ascii;\nwritePrecision  11;\n"
        + "writeCompression off;\ntimeFormat      general;\ntimePrecision   6;\n"
        + "runTimeModifiable false;\nadjustTimeStep  no;\n"
    )


def _u_field(speed):
    vy = -speed + 0.0  # normalizes -0.0 to 0
    return (
        _foamfile("volVectorField", "0", "U")
        + "dimensions      [0 1 -1 0 0 0 0];\n\ninternalField   uniform (0 0 0);\n\nboundaryField\n{\n"
        + "    floor\n    {\n        type            noSlip;\n    }\n\n"
        + "    ceiling\n    {\n        type            noSlip;\n    }\n\n"
        + "    inlet\n    {\n        type            fixedValue;\n"
        + f"        value           uniform (0 {vy:g} 0);\n    }}\n\n"
        + "    sides\n    {\n        type            zeroGradient;\n    }\n\n"
        + "    planar\n    {\n        type            empty;\n    }\n}\n"
    )


def _block_mesh_dict(nx):
    ny, nmid = nx // 4, nx // 8
    nside = (nx - nmid) // 2

    def v(i, ky, kz):  # kz 0 -> z=0, 1 -> z=_Z1; ky 0 -> y=_Y0, 1 -> y=_Y1
        return i * 4 + ky * 2 + kz

    verts = [
        f"    ({x:g} {y:g} {z:g})" for x in _XS for y in (_Y0, _Y1) for z in (0.0, _Z1)
    ]
    blocks = "\n".join(
        f"    hex ({v(i, 0, 0)} {v(i + 1, 0, 0)} {v(i + 1, 1, 0)} {v(i, 1, 0)}"
        f" {v(i, 0, 1)} {v(i + 1, 0, 1)} {v(i + 1, 1, 1)} {v(i, 1, 1)})"
        f" ({nmid if i == 1 else nside} {ny} 1) simpleGrading (1 1 1)"
        for i in range(3)
    )

    def patch(name, ptype, faces):
        body = "\n".join("            " + f for f in faces)
        return (
            f"    {name}\n    {{\n        type            {ptype};\n"
            f"        faces\n        (\n{body}\n        );\n    }}"
        )

    floor = patch(
        "floor",
        "wall",
        [
            f"({v(i, 0, 0)} {v(i + 1, 0, 0)} {v(i + 1, 0, 1)} {v(i, 0, 1)})"
            for i in range(3)
        ],
    )
    ceiling = patch(
        "ceiling",
        "wall",
        [
            f"({v(i, 1, 0)} {v(i, 1, 1)} {v(i + 1, 1, 1)} {v(i + 1, 1, 0)})"
            for i in (0, 2)
        ],
    )
    inlet = patch(
        "inlet", "patch", [f"({v(1, 1, 0)} {v(1, 1, 1)} {v(2, 1, 1)} {v(2, 1, 0)})"]
    )
    sides = patch(
        "sides",
        "patch",
        [
            f"({v(0, 0, 0)} {v(0, 0, 1)} {v(0, 1, 1)} {v(0, 1, 0)})",
            f"({v(3, 0, 0)} {v(3, 1, 0)} {v(3, 1, 1)} {v(3, 0, 1)})",
        ],
    )
    planar = patch(
        "planar",
        "empty",
        [
            f"({v(i, 0, 0)} {v(i, 1, 0)} {v(i + 1, 1, 0)} {v(i + 1, 0, 0)})"
            for i in range(3)
        ]
        + [
            f"({v(i, 0, 1)} {v(i + 1, 0, 1)} {v(i + 1, 1, 1)} {v(i, 1, 1)})"
            for i in range(3)
        ],
    )
    return (
        _foamfile("dictionary", "system", "blockMeshDict")
        + "scale           1;\n\nvertices\n(\n"
        + "\n".join(verts)
        + "\n);\n\n"
        + "blocks\n(\n"
        + blocks
        + "\n);\n\nboundary\n(\n"
        + "\n\n".join([floor, ceiling, inlet, sides, planar])
        + "\n);\n\nmergePatchPairs\n(\n);\n"
    )


def create(root: Path, nx: int, dt: float, speed: float) -> None:
    """Write a fresh icoFoam slot case under `root`; refuses existing paths."""
    key = (nx, dt, speed)
    if key not in ALLOWED:
        raise ValueError(
            f"unsupported (nx, dt, speed)={key!r}; allowed: {sorted(ALLOWED)}"
        )
    root = Path(root)
    if root.exists() or root.is_symlink():
        raise FileExistsError(f"target exists, refusing: {root}")
    if isinstance(nx, bool) or not isinstance(nx, int) or isinstance(speed, bool):
        raise ValueError("invalid case types")
    root.mkdir(parents=True, exist_ok=False)
    write_every = int(round(_WRITE_EVERY / dt))
    files = {
        "system/controlDict": _control_dict(dt, write_every),
        "system/blockMeshDict": _block_mesh_dict(nx),
        "system/fvSchemes": _FV_SCHEMES,
        "system/fvSolution": _FV_SOLUTION,
        "0/U": _u_field(speed),
        "0/p": _P_FIELD,
        "constant/transportProperties": _TRANSPORT,
    }
    for rel, text in files.items():
        path = root / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="ascii")
