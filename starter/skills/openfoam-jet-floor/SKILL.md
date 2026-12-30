---
name: openfoam-jet-floor
description: Reproduce a small jet impingement experiment with OpenFOAM, or audit saved fields without the solver. Use for pressure integration, boundary flux checks, a mesh and time-step comparison, and a standalone interactive airflow plot.
---

# Test a jet against a floor

Allow **5–10 minutes** for an agent to read, run, verify and explain the starter with the four 2D cases on an already configured machine. The solver budget below is only one part of that estimate. Installation and vehicle CFD are separate.

Read [the protocol](references/protocol.json) and [the case notes](references/case.md). Identify the requested mode before running. Default to the supplied record when the user wants a review. Running a fresh calculation requires a request to solve and an existing local OpenFOAM environment. Use a new output directory. Commands below start in this skill directory.

### Predict and choose evidence

```sh
python3 -B scripts/run_floor.py --plan
python3 -B scripts/run_floor.py --out saved
```

Write down what should happen at zero speed, where pressure should rise with the jet on, and which quantities must agree on the two grids. The saved command re-scores a compact record of four simulations. It cannot reproduce the native fields that were discarded.

### Fresh solve on request

In a trusted shell with the [OpenFOAM.com v1912 tools](references/case.md) available, run

```sh
python3 -B scripts/run_floor.py --solve --out fresh
```

Use one CPU, no MPI or GPU. Four serial cases get **120 seconds in total** for the solver tools. Keep more than 128 MiB free. Retain failed folders and logs. Do not edit thresholds, replace failure with saved data, install software, switch solvers, add parallel workers or launch vehicle cases implicitly. If native tools are absent, report the missing prerequisite and offer saved mode under its own label.

### Inspect, compare, explain

1. Inspect `result.json` and open `index.html`. In fresh mode also inspect `raw/*/log.checkMesh` and `raw/*/log.icoFoam`. Check step counts and final times, the Courant number, frame coverage, the imposed inlet and the boundary flux sum.
2. Check that the rest case stays still. Integrate gauge pressure in Pa over the actual floor area for the 10 mm span. Use the late average force and sampled peak pressure as two separate criteria. Compare fine against reference at the same time step, then half against reference on the same grid.
3. Report saved or fresh, solver, peak Courant number, mean downward force in N, peak Pa, both relative changes for both controls and a decision. Exit 2 means incomplete or invalid evidence. Exit 3 means the sensitivity screen failed. Keep either failure visible. A successful screen covers only these comparisons.
4. For follow-up work, freeze a new question and its control in a separate experiment. For example, test a wider domain at the same resolution before assuming the zero-pressure side boundaries are far enough away.

A downward pressure load on a floor does not act on the vehicle. This small, slow, incompressible slot cannot validate the moving-car thrust, the visible mist or turbulence.
