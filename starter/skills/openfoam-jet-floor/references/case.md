# Try OpenFOAM on a laptop

Allow **5–10 minutes** for an agent to reproduce and explain the exercises on a configured machine. This planning estimate includes the four small 2D cases and verification. It excludes installing the tools, exporting Blender scenes and simulating a vehicle.

**Question** — How much does the pressure footprint of a small downward jet change when we refine the grid or shorten the time step?

This example was sized for a reader to run, inspect and challenge. It deliberately uses a slow slot jet. The separate airborne records require a different solver and moving mesh.

## Set up a shell

The native route targets **OpenFOAM.com v1912** with `blockMesh`, `checkMesh`, `icoFoam` and `postProcess`. Python 3.10+ uses the standard library. The [Debian 12 package](https://packages.debian.org/bookworm/openfoam) offers the 1912.200626 release. Users who choose to install it in a separate Debian 12 environment can run `sudo apt-get install openfoam` after updating their package index. Installation is outside the skill. No package manager, login, sudo or Docker is required for the saved-data path.

For Debian’s layout, start a new Bash shell. If the package is installed elsewhere, use that installation’s own environment script instead.

```bash
export WM_PROJECT_DIR=/usr/share/openfoam
export FOAM_ETC="$WM_PROJECT_DIR/etc"
command -v blockMesh checkMesh icoFoam postProcess
icoFoam -help
```

Check the reported version. An OpenFOAM Foundation release, another OpenFOAM.com version or a differently named module may require changes. The runner checks the native build string and stops on an incompatible version. Use a short ASCII path without spaces. No GPU or parallel setup is needed.

From the **starter folder containing `lab.py`**, use the following commands. The third reads raw fields again without calling OpenFOAM.

```sh
python3 -B lab.py plan
python3 -B lab.py solve
python3 -B lab.py verify --out runs/fresh
```

For just the jet experiment, start inside this skill folder and use `python3 -B scripts/run_floor.py --solve --out fresh`. The same command without `--solve` reads the compact archive. An existing output path is always refused. Use a fresh name for repeats. Fresh runs leave four inspectable case trees under `raw/` in the floor output.

## Predict before running

A uniform downward inlet should leave the floor near the centre at higher pressure than near the open sides. At rest there should be no pressure force. The [fixed protocol](protocol.json) sets the tolerances before calculation. Only compare cases against the named reference.

| Case | Cells in x × y | Δt | Inlet | Purpose |
|---|---:|---:|---:|---|
| rest | 80 × 20 | 1 ms | 0 | Detect spurious motion |
| reference | 80 × 20 | 1 ms | 0.15 m/s | Set the reference footprint |
| fine | 128 × 32 | 1 ms | 0.15 m/s | Change spacing alone |
| half | 80 × 20 | 0.5 ms | 0.15 m/s | Change time step alone |

The box spans x = −40 to +40 mm. For this **local 2D problem**, y rises from the floor to 20 mm. A 10 mm slot is centred in the ceiling and points along −y. The 10 mm span in z is one cell thick with [empty front and back planes](https://doc.openfoam.com/2212/tools/processing/boundary-conditions/rtm/constraint/empty/). The car uses a separate Z-up frame. The remaining ceiling and floor are no-slip, and the open sides fix zero gauge pressure with zero normal velocity gradient. All initial internal fields are zero. With ν = 1.5 × 10⁻⁵ m²/s the slot Reynolds number is 100.

The case uses [icoFoam](https://doc.openfoam.com/2306/tools/processing/solvers/rtm/incompressible/icoFoam/) for transient incompressible laminar flow. The generated dictionaries fix Euler time integration, linear convection, two PISO correctors and absolute linear solve tolerances of 10⁻⁸. Those documentation links describe the equations and boundary condition. The included dictionaries and v1912 run define this experiment.

## Trace a force back to the mesh

1. Read `raw/reference/system/blockMeshDict`, `0/U`, `0/p` and the logs. `blockMesh` creates three connected blocks. `checkMesh` must print `Mesh OK.` and the expected cell count. `icoFoam` must complete all steps. `postProcess -func writeCellCentres -time 0.36` maps actual cells to display order, x varying fastest. The grid is fixed.
2. Inspect `0.36/U`, `p` and `phi`. Every saved sample must balance the inlet and open boundary volume flows within 0.1% of 1.5 × 10⁻⁵ m³/s. At rest the absolute flux limit is 10⁻¹² m³/s. The inlet sign is outward, so incoming flux is negative. The walls must have zero flux. The reported Courant number must stay at or below 0.8 at every step.
3. The solver’s [kinematic pressure](https://doc.openfoam.com/2306/tools/processing/solvers/algorithm-kinematic-pressure/) is in m²/s². The floor uses zero normal pressure gradient. Multiply the adjacent cell value by the assumed 1.225 kg/m³. Integrate the resulting signed gauge Pa over each floor face of area `(0.08 / nx) × 0.01 m²`. Positive force acts downward on the floor. This is a pressure integral only.
4. The run lasts 0.36 s. At 0.24, 0.27, 0.30, 0.33 and 0.36 s, average the integrated force by trapezoids. Also take the largest sampled pressure over all floor locations and those five times. The viewport spans all twelve writes with velocity arrows and its own pressure scale. Velocity components in the display copy are rounded to seven decimal places in m/s.
5. Both relative changes for both metrics must be at most 5%. The rest limit is 10⁻¹¹ N net and 10⁻¹⁰ m/s maximum speed. An invalid input or incomplete solve stops the study. A valid record missing the sensitivity criterion returns **HOLD** and keeps the evidence.

The initial step change, open boundaries, finite span convention, finite grid and late window all influence this result. Passing a two-grid comparison does not establish a convergence rate or validate the physics against a measurement. Do not extrapolate it to a compressible jet or a moving vehicle.
