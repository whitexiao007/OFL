# What would change the conclusion?

The investigation is built around a possible failure. A prescribed path can look convincing even if the calculated forces could never sustain it. A useful agent must be able to find that inconsistency and stop.

## Design decisions

The [AI-CFD-Scientist skill catalog](https://github.com/csml-rpi/AI-CFD-Scientist/blob/main/cfd-skills/README.md) separates stages of a research study. Its [mesh check](https://github.com/csml-rpi/AI-CFD-Scientist/blob/main/cfd-skills/cfd-mesh-gate/SKILL.md) and [closing audit](https://github.com/csml-rpi/AI-CFD-Scientist/blob/main/scripts/stage_gate_audit.py) informed this much smaller lifecycle. Here the runner keeps one hypothesis, one rest case, two controlled comparisons and an explicit decision. There is no upstream installation or generated manuscript.

| Stage | Record | Stop or reconsider when |
|---|---|---|
| Define | [Fixed question and thresholds](../skills/openfoam-jet-floor/references/protocol.json) | The decision criterion changed after inspecting results. Register a new study instead. |
| Build | `form/geometry.json` and the individual case dictionaries | A surface is open, bounds or orientation are inconsistent, or the case differs from the declared inputs. |
| Solve or inspect | `floor/raw/` in fresh mode, `floor/record.json` in either mode | A case lacks a time, a solver stopped or the inlet and boundary fluxes disagree. |
| Compare | `floor/result.json` and `audit/result.json` | A sensitivity limit fails or the stored motion cannot be reconstructed. Keep the failure. |
| Verify | `files.json` and a second calculation from source files | Data, plots or computed summaries drift. A byte match alone cannot establish physical truth. |

The command `python3 -B lab.py verify` reconstructs the geometry, replays the histories, recomputes the scores and rebuilds the viewer for comparison. On a fresh study it re-reads raw fields and regenerates the original case dictionaries in temporary storage. Its receipt detects accidental changes and is not a digital signature. Verify a run with its original code and interpreter. A different system may vary in the last floating-point digits.

## Interpret the results

**Three independent examples.** The small car mesh supports inspection and geometry experiments. The field belongs to an isolated 2D slot at Reynolds number 100. The impulse audit uses two earlier moving-mesh vehicle simulations with no road in the fluid domain. The full application’s guided motion, illustrative mist and neural displays are out of scope here.

**Two questions about air.** The slot example integrates normal pressure on the floor. The audit integrates signed upward air force on the vehicle over time. Adding the floor reaction to a vehicle force balance counts a force on the wrong object.

**Two questions about motion.** The first vehicle calculation prescribed a 3.12 s roll and returned air loads. The second allowed those loads, computed during that second run, to change vertical motion and roll. Forward travel remained constrained. Both use constant mass, modelled air supply and simplified boundaries. Their shared command history is shorter than the first record. See the [experiment notes](../skills/audit-virtual-flight/references/experiment.md).

## A small reproduction target

The included [floor record](../skills/openfoam-jet-floor/assets/record.json) is from OpenFOAM.com 1912 patch 200626. Mean force is the trapezoidal average from 0.24 to 0.36 s. Peak pressure is the maximum over the sampled floor and that interval.

| Run | Downward mean, µN | Peak, Pa | Mean change | Peak change |
|---|---:|---:|---:|---:|
| Rest | 0 | 0 | — | — |
| Reference | 1.63687 | 0.0101060 | — | — |
| Fine grid | 1.62356 | 0.0101210 | 0.813% | 0.149% |
| Half step | 1.63710 | 0.0101320 | 0.014% | 0.258% |

These are numerical reference values rounded for reading. Compare the underlying JSON when investigating a discrepancy. The 5% criterion only screens discretization sensitivity. For external validation, specify the inlet, fluid, geometry, instruments, time window and uncertainty of a matched experiment before fitting any adjustment.

## Transfer the method

For a pump, replace the jump with a measured operating change. Define a control volume, sign convention and common clock. Close one mass or energy balance before fitting a model. Hold back complete operating cycles for comparison. Label simulated, measured and assumed channels individually. Document missing sensors and reject claims the available measurements cannot support.
