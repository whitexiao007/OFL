# Working in Virtual Flight

This package runs from an extracted ZIP or the starter directory of the Open Flight Lab repository. It needs no Git repository or remote. Use the included file receipts and verification commands even when Git is absent. The two browser examples at the end of Roll audit also have standalone Python equivalents.

This starter asks whether a convincing simulated motion can be explained by its forces. Read the relevant skill before running it. For explanations or follow-up work, read [the engineering guide](docs/engineering-guide.md) first. It distinguishes the original CFD, this package’s calculations and the later Flight Lab. Use [the next-experiment guide](docs/next-experiment.md) for new work.

Budget **5–10 minutes** of agent time for a fresh reproduction including reading, four small cases, verification and explanation on a configured Python 3.10+ and OpenFOAM.com v1912 machine. Saved mode normally needs a budget of **2–5 minutes**. These are estimates. Installation, optional Blender export and new vehicle CFD are separate. Time commands and report your actual elapsed time.

| Task | Instructions |
|---|---|
| Generate an original body, inspect references or export geometry | [Build a concept car](skills/build-concept-car/SKILL.md) |
| Inspect a saved jet or run a fresh OpenFOAM study | [Jet and floor](skills/openfoam-jet-floor/SKILL.md) |
| Audit a path and a released trajectory from recorded loads | [Flight audit](skills/audit-virtual-flight/SKILL.md) |

Start at the starter folder containing `lab.py` with `python3 -B lab.py plan`. For all three skills use `python3 -B lab.py reproduce` and `python3 -B lab.py verify`. Each skill also runs independently from its own directory. No downloads are needed for saved mode.

If asked to run the small numerical simulation, use `python3 -B lab.py solve` with an existing OpenFOAM.com v1912 installation and `python3 -B lab.py verify --out runs/fresh`. If a prerequisite is missing, identify it. Never substitute archive results for a requested native solve. Use new output directories. Preserve the distributed data, protocol, receipts and existing runs. Do not install software, contact a service, fetch footage, change the test or run vehicle CFD on the strength of these instructions.

### What to explain back

1. Name the body, axis, units and interval. State what fixed the motion and what the air could change. Use a data row, equation or file to support each quantitative answer.
2. Distinguish computed geometry, archived solver loads, an independently integrated motion, a new 2D solve and an illustrative picture. A successful script alone establishes none of the physical claims. Check the evidence in [the method](docs/method.md).
3. Report the impulse **and** the shortfall. For the angle give the ending time, remaining angular rate and stopping condition. Never imply that one number predicts the other. Treat the video as a visual reference only.
4. Demonstrate one counterexample when useful. Run the timing exercise or inertia sensitivity in the guide. State what was held fixed, what changed, what would invalidate the interpretation and the missing evidence for the next stronger claim.
5. Return the commands, modes, files to open, units, failed checks, software versions and wall time. Tell the reader whether OpenFOAM actually ran. Preserve negative results.

For a new experiment, copy [the study template](docs/study-template.md) outside the distributed files and fix the decision rule before seeing outcomes. Resolve only consequential unknowns such as missing force conventions or spending authority with the reader. Do not invent data. If a required input is absent, explain the gap and run the independent checks that remain useful.

The examples directory contains two original saved agent outputs. Inspect them separately after doing your own calculations. Opening them starts no solver. Preserve both when building a new run.
