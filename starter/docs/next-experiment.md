# A route from the mini lab to a larger study

Start with the [engineering guide](engineering-guide.md). Pick **one** question below. Give the reader a prediction, the smallest check that might overturn it and the expected cost. Keep the distributed package intact. Put experiments in a new directory beside the baseline. Copy [the study sheet](study-template.md) there. These are independent projects a reader may choose, without any assumed access to the original research environment.

## 1. Audit a new signal

**Use when** a reader has a history of vertical force and a target or measured motion. The fastest first check is whether total impulse is sufficient. The next check is whether the body would be in the right place at the right time.

1. Identify the body and its mass. Choose an airborne interval with constant mass, fixed gravity and no support other than the supplied force. If an external force, changing mass or an unmeasured contact matters, write down the new momentum balance before computing a percentage. Never silently treat a missing force as zero.
2. Convert to the [column contract](../skills/audit-virtual-flight/references/experiment.md). Use seconds from zero, SI, a uniform clock, upward-positive world force excluding gravity, and independent endpoint velocities. Rotate body-frame forces into the world **at each sample** before averaging. Document smoothing, unit changes and timing offsets. Check sensor saturation and missing intervals. Do not smooth through impact.
3. Use the following commands on a compatible file. Replace the path, mass and gravity with the study values. For a known vertical-only synthetic fixture the other fields may be zero by construction. With missing measurements, define a separate reduced input schema and document the unobserved fields. Do not manufacture measured values to satisfy this parser.

```sh
python3 -B skills/audit-virtual-flight/scripts/check_flight.py --budget my-run.csv --mass 1800 --gravity 9.81
python3 -B skills/audit-virtual-flight/scripts/timing.py --csv my-run.csv --mass 1800 --gravity 9.81
```

4. Report the signed impulse residual, endpoint velocity and height differences, largest sampled height discrepancy and its time. If the target impulse is zero or negative, use the signed residual. Compare against sensor uncertainty. For example, a persistent +10 N force bias over 3 s adds 30 N·s and, from rest, 0.025 m of height error at 1,800 kg. Replaying a sensor-derived force against an altitude reconstructed from the same signal is a consistency test. Seek an independent height measurement for validation.

## 2. Take the car beyond its silhouette

**First experiment** — generate a longer body and compare against the default after `lab.py reproduce`.

```sh
python3 -B skills/build-concept-car/scripts/build.py --length 4.65 --out runs/longer
```

Compare `runs/demo/form/geometry.json` and `runs/longer/geometry.json`. Check the x span, roof and base, signed volume, wheel contact and visible outlet locations. Use the same camera presets in both HTML files. The dimensions are design choices. Record which details scale and which are fixed. A change in volume alone says nothing about drag.

For more realism start with [the viewing guide](../skills/build-concept-car/references/video-notes.md). Log a video ID, time, camera angle, directly visible cue and uncertainty for each new observation. Use separate views for fitting and for checking the silhouette. Estimate a camera for each shot. Work in image ratios until a known scale is visible in the same plane, and break tracking at edits. A single view rarely fixes depth. Do not infer pressure, mass flow or thrust from plume brightness. For a door study give each moving panel a separate mesh, a proposed hinge frame and angle range. Check interference through the whole motion and label inferred mechanism details.

The renderer uses the detailed parts. `collision.obj` is a coarse box. `envelope.stl` is a numerical starting surface in metres. To use it in flow calculations, first confirm normals, intersections, scale, clearance and reference point. Build separate boundary patches and check actual areas and normals. Do a volume-mesh check on the resulting domain. Avoid treating gold trim and visual outlet cylinders as flow boundary conditions.

## 3. Investigate the small jet before moving a car

**Question** — do nearby pressure boundaries distort the footprint? The four included cases test grid spacing and time step. A wider box addresses a different source of error.

* Use the original [case](../skills/openfoam-jet-floor/references/case.md) and the actual `runs/fresh/floor/raw/reference` dictionaries as controls. Preserve the originals. In a working copy outside the verified study, keep y height 20 mm, slot 10 mm, span 10 mm, Δx = Δy = 1 mm, speed, viscosity, time step and output times unchanged.
* A concrete comparison increases x from ±40 to ±60 mm. The new grid would be 120 × 20 × 1 cells. Keep the inlet at ±5 mm. Add exactly 20 columns on each outer side. Retain the same front and back convention and outlet treatment. The supplied generator and reader deliberately assume an 80 mm box. Implement independent x and y counts in the new code, including the cell-centre and floor-area checks, before using the new dimensions.
* Register the metric and tolerance first. For example, compare mean downward force over the **common** floor from −40 to +40 mm and the peak pressure over that same interval at the original five late times. Report the additional strip forces separately. Comparing entire floors would change the integration area. Include a manufactured uniform-pressure test whose answer is pressure times area, a zero-flow check, mesh count, flux, Courant and final-time checks. Stop on a failed control.
* For a reader-approved local run use a new folder, one core, a time and disk cap, and the original solver family. Keep logs, fields, dictionaries and a new study identifier. Never edit the baseline digest, replace a failed run, or reuse its PASS on new data.

The width comparison is a proposed follow-up. No wider-domain result ships here.

### Where to change code

| Module | Role |
|---|---|
| [concept.py](../skills/build-concept-car/scripts/concept.py) and [build.py](../skills/build-concept-car/scripts/build.py) | Parametric sections, generated parts, geometry tests and exports |
| [slot_case.py](../skills/openfoam-jet-floor/scripts/slot_case.py) | Fixed domain, fields and OpenFOAM dictionaries |
| [foam_read.py](../skills/openfoam-jet-floor/scripts/foam_read.py) and [run_floor.py](../skills/openfoam-jet-floor/scripts/run_floor.py) | Native arrays, time and face checks, provenance and browser record |
| [score.py](../skills/openfoam-jet-floor/scripts/score.py) | Comparison rules. Register new rules separately before calculating new scores |
| [check_flight.py](../skills/audit-virtual-flight/scripts/check_flight.py), [timing.py](../skills/audit-virtual-flight/scripts/timing.py) and [inertia.py](../skills/audit-virtual-flight/scripts/inertia.py) | Impulse, timing and rotational response |
| [lab.py](../lab.py) and [contract tests](../tests/test_contract.py) | Rebuild, reconcile and detect outputs that no longer agree with inputs |

## 4. Build a new flight experiment in stages

### How the larger Flight Lab works

In **Crossing**, guidance compares the live state to a reference, proposes ten outlet commands and adjusts them as the car responds. During an override the user changes a command. When released, guidance resumes, so a similar landing can reflect successful correction. **Pilot** disables the automatic roll. Both modes advance translation and rotation in the browser with gravity, estimated air loads and wheel contact. The load model starts from outlet momentum, blends in a small ridge-regression correction fitted to earlier simulated loads within a limited regime, and falls back to a simpler approximation elsewhere. It missed its original scaled load target. Treat the live response as a demonstration. Mist follows the simulated outlet speeds and is illustrative. Neither this effect nor the mini lab requires PhysicsNeMo.

**OpenFOAM** in the larger application plays a different, previously computed vehicle experiment. The original solver exchanged the preceding fluid load and the next rigid-body pose every 50 µs. The six-axis simulation used changed outlet geometry, supply conditions and commands. Launch, high arc and return used separate flow domains. The road was absent during the high arc. The scene truck was a clearance check. Do not claim a continuous wake across restarts or a measured floor field in the missing interval. Camera, slice or playback changes do not recompute CFD.

To reproduce that exact run a reader would need the corresponding moving grids, boundary patches, solver modifications, inertia and contact definitions, actuator histories, guidance, restart transfers and time-synchronized output. To reproduce the full site they would also need the fitted coefficients, detailed scene and web code. This package supplies an independent starting point and a way to audit results.

### A practical build order

1. **Separate physics and drawing.** Fix SI, a right-handed body frame (+x nose, +y left, +z up), a world frame, the center of mass, inertia tensor, angle convention and a common clock. Begin with height and roll. Test ballistic motion, steady support and a known torque pulse against closed-form answers. Check time-step sensitivity before adding a controller.
2. **Account for the air once.** For an isolated uniform outlet a first estimate of reaction magnitude is `ṁU + (p_exit − p_ambient)A` with velocity relative to the body. Record assumptions on mass supply and density. For a CFD boundary use actual face flux, pressure and shear with a declared surface orientation. If a solver total already includes a term, do not add it again. Sum moments about the same center with `r × F`. Pressure on the road acts on the road. Ground effects on the car appear in the vehicle loads.
3. **Qualify a stationary case.** Begin with no discharge, then symmetric discharge, then an asymmetric pulse with an expected moment sign. Compare integrated loads with independent surface or control-volume balances. Separate startup, powered and shut-off windows. Vary time step and mesh independently, including the gap above the road. Record flow and command histories together. Resolve or quantify discrepancies before expanding. Choose a suitable fluid model for the regime. The slow slot solver cannot represent high-speed, compressible discharge.
4. **Test the direction of coupling.** For a prescribed path, pass pose and commands to the fluid and compare its loads with the motion required. For a load-driven study, pass the prior fluid load and gravity to the body step, then pass the new pose and delivered commands back to the fluid. Repeat until the first registered stop. Record which coordinates remain constrained. Test with guidance off before testing recovery. Report contact and any imposed assistance separately.
5. **Keep the browser honest.** Export time, pose, applied commands, estimated loads by source, contact, support flags and field timestamps. The numerical step should be independent of browser frame rate. Use a fixed camera and identical scale for comparisons. Switching off the effects must leave the trajectory unchanged. Label recorded, predicted and illustrative layers and leave unsupported intervals blank.

### If a reader wants to learn a surrogate

Keep a simple baseline such as outlet momentum plus a fitted residual. Split by whole maneuver and reserve a new maneuver family before fitting. Give each method the same causal history and allowable future controls. Compare force and moment errors, signed impulse, height and angle drift, and runtime on the same target device. Test coast-down and unseen commands separately. Add a history model only if it improves a predeclared test. When signals lie outside training support, show a warning and identify the fallback.

A field model can be evaluated separately on matched grids and timestamps. Report relative velocity error, near-floor reach, pressure and worst cases alongside any visual improvement. Numerical agreement with another calculation is distinct from agreement with a calibrated instrument. Validate against matched independent lab data before claiming measurement accuracy. Never infer measured turbulence or safe steering from a convincing picture.

### Transfer to an industrial asset

For a pump transient, define a control volume and synchronize speed, flow and pressure channels. Check mass storage against inlet minus outlet flow and compare hydraulic power `Δp × Q` with available shaft power, including storage terms when relevant. Keep simulation, laboratory and field channels distinct. Test a fixed bias correction against an update using noisy, delayed readings on whole withheld cycles. Log missing data and unsupported operating regimes. The same evidence and stopping rules transfer even though the governing model changes.
