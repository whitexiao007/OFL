# From a convincing roll to a testable model

Use this page when a reader asks **why**, **how much can I reproduce**, or **what would we build next**. All commands start at the starter folder containing `lab.py`. [Run the original checks](agents.md) before interpreting a variant. Preserve the original results so the two versions remain comparable.

## Start by drawing the arrows

Ask which quantities the author prescribed, which the solver computed, and which were drawn only for the viewer. These answers change across experiments.

| Scene or study | What goes in | What comes back | What a reader can reproduce here |
|---|---|---|---|
| Concept car | Illustrative dimensions and public visual cues | Original triangles and inspection plots | Rebuild, change dimensions and export editable geometry |
| Jet & floor | One slow, downward slot over a stationary wall | A velocity field and a pressure footprint | Inspect four saved runs or compute all four with OpenFOAM |
| Roll audit, prescribed | A path through a complete roll and two outlet-bank commands | Air loads along that imposed path | Integrate the original numerical loads and test the path |
| Roll audit, released | The same bank commands during the common clock, constrained forward travel and the current pose | Air loads update height and roll, which affect the next flow solution | Replay the state updates from saved loads and check the recorded states |
| Full Flight Lab, Crossing and Pilot | Guidance or user input, current state and outlet response | A browser model advances six degrees of freedom | Understand the design below. The controller, fit, scene and solver are separate |
| Full Flight Lab, OpenFOAM | A recorded, staged six-axis simulation | Playback of recorded poses, loads and selected fields | Understand the coupling. This later recording is separate from both audit CSVs |

**The three exercises stand alone.** The example STL has no nozzle openings. The slot has no car. The archived car loads came from a different surface. There is no conversion factor that connects the slot force to the roll.

## Why the two headline numbers are different

**1. Can the air pay for the prescribed motion?** Take upward as positive. With constant mass and only gravity and air acting vertically, Newton’s law integrated over the chosen interval gives

```text
required impulse  = mass × (final vertical speed − initial vertical speed + g × duration)
available impulse = ∫ upward air force dt
residual           = available − required
```

In [the first record](../skills/audit-virtual-flight/assets/prescribed.csv), the vertical speeds at the endpoints are effectively equal. Supporting a hypothetical 1,800 kg for 3.12 s requires 1,800 × 9.81 × 3.12 = **55,092.96 N·s**. Trapezoids over 7,801 samples give **27,983.14 N·s**. The air supplied **50.793%** of what the path required, leaving a deficit of **27,109.82 N·s**. The movie can still show a perfect turn because the calculation was given that turn.

`up` is already the signed world-vertical sum of outlet momentum, pressure and shear. During inversion a jet can push downward in the world. Summing magnitudes, adding the reaction again or treating pressure on the road as lift would change the question.

**2. What happens when the loads can change the motion?** The [second record](../skills/audit-virtual-flight/assets/released.csv) contains air loads recalculated along its own path. Check the 2,162 common command pairs. The solver advances rise and roll only. Use a 0.0004 s interval and the previous sample’s force and torque. Hold the body until upward force reaches weight. Let height respond on that interval and roll respond from the next. For each active coordinate integrate acceleration to speed, then integrate the mean of the two endpoint speeds to position.

The car rose about **0.110 m**. Its last saved angle was **14.259° at 0.8644 s**, still turning at **93.12°/s**. The next step would have crossed below the initial height. There was no modeled road in this case and the record gives no final landing angle. The air briefly exceeded weight, even though the longer imposed motion had a large net shortfall.

An impulse fraction cannot be multiplied by 360° to obtain a response. Roll depends on the torque, the inertia and when the torque acts. Both numbers characterize early numerical experiments with a hypothetical external air supply. They are unsuitable as specifications for a real vehicle.

## Three experiments that a reader can change now

### A. Same force history, lighter hypothetical body

```sh
python3 -B skills/audit-virtual-flight/scripts/check_flight.py --budget skills/audit-virtual-flight/assets/prescribed.csv --mass 900 --gravity 9.81
```

Halving mass halves required impulse. The ratio becomes about **101.585%**. It passes a whole-interval budget alone. Ask the reader what would happen if the force arrived too late. A new mass would generally change the motion, flow and inertia in an actual coupled calculation.

### B. Same impulse, different timing

```sh
python3 -B skills/audit-virtual-flight/scripts/timing.py
```

Three [synthetic histories](../skills/audit-virtual-flight/assets/timing) request a stationary 10 kg body for one second at an illustrative gravity of 10 m/s². Each supplies exactly 100 N·s. All three finish at rest. Apply a constant 100 N and the body stays level. Give extra lift first and remove it later and the body ends **0.75 m higher**. Reverse the sequence and it ends **0.75 m lower**. This is unconstrained motion in open air. It has no floor or release condition.

For this exercise force changes linearly between samples. With accelerations `a` and `b` at the ends of an interval of length `dt`, add `v × dt + (2a + b) × dt² / 6` to height, then add `(a + b) × dt / 2` to speed. Keep this convention separate from the previous-step update of the released car. A trace can close the impulse balance and still miss the path.

### C. Change only the assumed roll inertia

```sh
python3 -B skills/audit-virtual-flight/scripts/inertia.py --factor 1
python3 -B skills/audit-virtual-flight/scripts/inertia.py --factor 1.25
```

Before scaling, independently reconstruct the original final angle from torque. Over an active interval, constant torque contributes `torque × dt × (end time − interval midpoint) / inertia` radians. An earlier torque has longer to move the body. The recorded angular impulse is about **1,247.84 N·m·s**. Raising roll inertia from 767.775 to 959.71875 kg·m² gives **11.407°** at the same endpoint, using the exact same torques. A different orientation would alter air loads. Label this a **fixed-load sensitivity**, never a new CFD prediction.

[Extend the study](next-experiment.md) for an independent history, a new flow case or a first coupled prototype.
