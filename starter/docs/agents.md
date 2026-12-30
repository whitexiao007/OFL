# Running the study with an agent

Plan on **5–10 minutes** for a first run including the small OpenFOAM study or **2–5 minutes** working from saved data, with the required tools already installed. That covers reading, execution, checking and a short explanation. These are planning estimates, independent of the solver’s 120-second budget. Count installation, Blender and any full-vehicle calculation separately.

Start in the extracted repository. No global skill installation is needed. [Codex](https://developers.openai.com/codex/skills/) can use project skills under `.agents/skills` and [Claude Code](https://code.claude.com/docs/en/skills) uses `.claude/skills`. The two sets of short entry files point to the same three `skills/<name>/SKILL.md` files. Use the root `AGENTS.md` or paste the path if your agent does not discover them. The viewer and Python calculations also work without an agent.

| Request | Codex | Claude Code |
|---|---|---|
| Make a variant 4.65 m long and compare the envelope | `$build-concept-car` | `/build-concept-car` |
| Review saved evidence or explicitly solve the small jet study | `$openfoam-jet-floor` | `/openfoam-jet-floor` |
| Recompute the impulse and released angle | `$audit-virtual-flight` | `/audit-virtual-flight` |

A portable skill is one complete folder from `skills/`, including its scripts, references and assets. A shortcut from a hidden directory is useful only inside this repository.

## Reproducibility test

Use distinct extractions for two agents with the same Python and OpenFOAM builds. Give each the same task with no target numbers. This tests whether they can **operate and interpret this package**. It does not show that either agent can independently reconstruct all the original research.

> Inspect the three skill instructions. State an expected sign and failure condition before running. Rebuild all three exercises from the archive and verify the results. Then run the fixed local OpenFOAM study once if the required tools are ready. Verify that run separately. Report what was calculated, what was read and what each result can establish. Give the mean force with units and both sensitivity comparisons, the impulse fraction, released angle, final time, mesh counts and viewer paths. Stop on failed evidence.

Inspect the output files before trusting the answer. Use the following checks in each copy.

```sh
python3 -B lab.py verify
python3 -B lab.py verify --out runs/fresh
python3 -B -m unittest discover -s skills/openfoam-jet-floor/scripts
python3 -B -m unittest discover -s skills/build-concept-car/scripts
python3 -B skills/audit-virtual-flight/scripts/check_flight.py --self-test
python3 -B -m unittest discover -s skills/audit-virtual-flight/scripts
python3 -B -m unittest discover -s tests
```

For a shared environment compare `runs/demo/result.json`, `runs/demo/index.html` and `runs/fresh/floor/record.json` across the two copies. Native logs include paths and wall time. Compare the numerical record instead. If a build differs, report the difference and solver versions explicitly. A comparison between the saved and fresh viewer files will include a deliberate source-label change.

Optional browser checks require Playwright for Python and Chromium already installed. If needed, set `CHROMIUM` to an executable path. Run the scripts with ordinary Python assertions enabled.

```sh
python3 -B tests/viewer_qa.py runs/demo/index.html
python3 -B tests/viewer_smoke.py runs/demo/form/index.html
python3 -B tests/software_qa.py runs/demo/form/index.html
python3 -B tests/flow_smoke.py runs/demo/floor/index.html
```

For a deeper check ask the agent to walk through [the three sensitivity exercises](engineering-guide.md) and to propose a falsifiable variant using [the study template](study-template.md).

## When a command stops

- **Wrong working directory** — the root runner starts beside `AGENTS.md`. A standalone skill command starts beside its own `SKILL.md`.
- **Existing output directory** — choose a new one with `--out runs/another` on both the build and verify commands. Inspect old evidence before deciding whether to remove it.
- **Missing solver, incompatible release or spaces in a native path** — read [case setup](../skills/openfoam-jet-floor/references/case.md). A review of saved data cannot replace a requested new run.
- **Code or data mismatch** — restore a clean copy from a trusted source. Keep intentional changes in a new experiment and document them. Use standalone skill commands for exploratory variants. The combined runner checks this edition’s files against `SOURCES.sha256`.
- **Exit 3** — at least one change exceeds the limit. State which quantity and which control failed. Do not report the study as verified by agreement.
