# Two example runs

Open [Codex](codex.html) or [Claude Code](claude.html) in a browser. These are self-contained outputs from the same three skills on an NVIDIA DGX Spark. Opening a saved example runs the viewer only. The **Fresh OpenFOAM** label records how its data were produced.

| What to try | Result in both files |
|---|---|
| Car → Underside | Four illustrative bottom outlets, two side outlets and four at the rear |
| Jet & floor → Arrows | One 2D slot jet, with a mean downward force of 1.637 µN on the floor from 0.24 to 0.36 s |
| Roll audit → Jump to return | A load-driven roll of 14.259° at the last available sample, 0.8644 s |
| Roll audit → Early, then Late | Identical upward impulse with a 1.5 m difference in final height in the synthetic example |

Each coding agent received a separate extraction of the same starter. Each ran the supplied commands, checked the numerical results and interpreted them. They used Python 3.12.3 and OpenFOAM.com v1912, patch 200626. All 144 native field files matched byte for byte across the two runs. The runs also produced identical HTML. This is a repeatability test on one machine. Last digits and display performance may vary elsewhere.

The two HTML files come from the tested edition before its examples and license files were packaged. The viewer and numerical inputs are unchanged. You can compare your output with either example after following the [agent instructions](../docs/agents.md). Opening the main [starter viewer](../index.html) instead shows the archived slot-jet calculation. In all three viewers the vehicle audit uses previously recorded loads.

© 2026 whitexiao007 and Open Flight Lab contributors. Original code is under the [MIT License](../LICENSE). Original simulation data and explanatory text are under [CC BY 4.0](../CC-BY-4.0.txt). See [credits](../CREDITS.md).
