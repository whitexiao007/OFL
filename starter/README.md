# Can the air actually lift the car?

A car can complete a perfect roll in a simulation when the solver is told how to move it. **Would the air loads support that path?** This lab lets you test the claim, inspect an original model and run a small OpenFOAM experiment.

**[Open the offline viewer](index.html)** · [Six YouTube references with timestamps](skills/build-concept-car/references/video-notes.md) · [How the evidence fits together](docs/method.md)

**Give your coding agent 5–10 minutes** to rebuild all three exercises, run four small OpenFOAM cases, verify the results and explain what changed. That estimate assumes Python 3.10+ and OpenFOAM.com v1912 are already working. It excludes installation, optional Blender export and any new vehicle CFD. Without OpenFOAM, allow **2–5 minutes** for the saved-data version. You can open the included viewer immediately.

On GitHub, [download the starter ZIP](https://github.com/whitexiao007/OFL/raw/refs/heads/main/downloads/flight-lab-skills.zip), extract it and open `flight-lab/index.html` in a browser. In a clone of the full repository, use `starter/index.html`. The viewer is one self-contained file. You can also send that file to someone who just wants to explore. JavaScript enables the instruments. The interactive car uses WebGL where available and a simpler software projection otherwise.

## See two completed runs

Open [Codex’s example](examples/codex.html) or [Claude Code’s example](examples/claude.html) in a browser after extracting the ZIP. Both agents ran the four small OpenFOAM cases and reproduced the same HTML. The **Fresh OpenFOAM** label describes how they created the records. [See the comparison method](examples/README.md).

The [full Open Flight Lab](https://ofl-388349168885.us-central1.run.app/) has the guided crossing, manual flight and a recorded 3D replay. This starter works independently and keeps the original detailed vehicle assets separate.

## Hand this to your agent

Open this folder in Codex or Claude Code, then paste the following.

> Read AGENTS.md and the three skills. First predict what evidence would rule out an unassisted roll. Rebuild the mini lab in saved mode, verify it and show me the viewer. Report the implied impulse shortfall, which motion was free, and the two sensitivity checks on the separate floor experiment. Tell me one thing each result cannot prove.

For readers who want their agent to actually run CFD, use this second prompt.

> Use the openfoam-jet-floor skill. Show me the fixed plan and check for the local OpenFOAM.com v1912 tools. If available, run all four small cases once on one CPU, verify the native outputs and compare against the saved record. Show the two plots and the largest relative change. If the tools are missing or a check fails, stop and tell me why. Leave existing work alone.

Then ask a question with a result you can test.

> Read docs/engineering-guide.md. Find three force traces that deliver exactly 100% of the required impulse but end at different heights. Explain the difference. Increase roll inertia by 25% with the recorded torques unchanged. Show the new angle and explain what would need to be recomputed before calling it a flight prediction.

## Or use the terminal

From the folder containing `lab.py` (`flight-lab/` in the ZIP or `starter/` in a clone), use Python 3.10 or newer. The core commands need only its standard library.

```sh
python3 -B lab.py plan
python3 -B lab.py reproduce
python3 -B lab.py verify
```

Open `runs/demo/index.html`. Its neighbour `result.json` records the numerical evidence. This path regenerates geometry, checks the archived OpenFOAM experiment and recomputes the flight audit offline.

For a **fresh OpenFOAM run**, start in a configured shell and use a path without spaces. See the [setup and case notes](skills/openfoam-jet-floor/references/case.md).

```sh
python3 -B lab.py solve
python3 -B lab.py verify --out runs/fresh
```

The fresh command computes the **2D slot jet**. It uses the same original display generator and the same two archived car histories as the saved command. Open `runs/fresh/index.html#floor` in a browser or open the file and choose **Jet & floor**. The solver budget is one CPU and 120 seconds total for the four cases. Expect about 15 MiB of working files. The native commands stop if free space reaches 128 MiB. To repeat, pass the same new `--out` directory to the build and verification commands. Existing runs are preserved.

## Three skills, three separate questions

| Skill | Try it | Evidence to inspect |
|---|---|---|
| [build-concept-car](skills/build-concept-car/SKILL.md) | Orbit the car. Turn on **Hull only**. | The geometry report, editable OBJ, closed STL and collision box. An optional Blender export creates a scene and GLB. |
| [openfoam-jet-floor](skills/openfoam-jet-floor/SKILL.md) | Scrub the jet, probe a cell and follow the pressure across the floor. | Rest, reference, finer grid and shorter time step. Fresh mode includes native logs and fields. |
| [audit-virtual-flight](skills/audit-virtual-flight/SKILL.md) | Compare the two clocks and pause when the short record ends. | Signed load histories, impulse balance and a replay of height and roll. |

The car example has ten visual outlet markers. The archived runs used different geometry and four broad outlets, with a hypothetical external air supply. The floor test uses one slow slot. Combining the three sets of numbers into a flight calculation would be a mistake.

## How much of Flight Lab is here?

This is a **runnable starter**. You can change body dimensions, generate an editable car, solve the jet problem and recompute both headline numbers. In **Roll audit**, change the assumed mass to explore the impulse budget. Scroll below the chart to change inertia or switch between early and late pulses. The recorded traces stay fixed.

You can rebuild the small jet flow from initial conditions. For the car, you can integrate the recorded air loads yourself, including the 2,162-sample height and roll history. Computing new car loads after changing a jet command would require the original moving-mesh solver setup. The full application, detailed vehicle and controller are separate.

## Beyond the starter

The [engineering guide](docs/engineering-guide.md) explains the two original simulations, the guided and manual modes of Flight Lab, and why its recorded OpenFOAM view is a separate experiment. It includes three runnable sensitivity exercises. [Plan the next experiment](docs/next-experiment.md) to audit your own CSV, investigate boundaries, or develop a coupled model. A [one-page study template](docs/study-template.md) keeps assumptions, evidence and decisions together.

## What you should find

On the prescribed path, the air supplied **27,983 N·s** of the **55,093 N·s** needed, about **50.8%**. In a separate run with the same commands during the shared interval, the loads drove height and roll. The car reached **14.26°** at 0.8644 s and was still rotating when the record ended. That is a result of this numerical setup. The data do not capture a landing or establish the performance of a real vehicle.

The [agent guide](docs/agents.md) includes discovery, independent checks and troubleshooting. The [method](docs/method.md) credits [AI-CFD-Scientist](https://github.com/csml-rpi/AI-CFD-Scientist) for the staged research workflow. Yipeng Gao and the [3DCodeVerse team](https://github.com/gaoypeng/3dcodeverse) inspired the visual approach. See [credits and scope](CREDITS.md).

Each floor frame shows the instantaneous downward force. Use the separate **0.24–0.36 s mean** for the grid and time comparisons. The force on the floor must never be counted as extra vehicle lift.

This independent educational starter excludes the full Flight Lab, proprietary specifications, original media, large CFD cases, model weights and services.

## Reuse

Original code and skills use the [MIT License](LICENSE). Original documentation and simulation data use [CC BY 4.0](CC-BY-4.0.txt). For credits and scope see [CREDITS.md](CREDITS.md).
