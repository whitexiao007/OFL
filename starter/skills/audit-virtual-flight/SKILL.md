---
name: audit-virtual-flight
description: Check whether a simulated vehicle had enough upward impulse to follow a specified path. Compare a prescribed roll with a load-driven one, change inertia, explore force timing or audit a new vertical load history.
---

# Audit a virtual flight

Ask which motion the solver imposed, which coordinates could respond to force and which loads include gravity. Resolve an unknown sign or datum before summing anything. The supplied [experiment](references/experiment.md) answers these questions for the example.

### Reproduce the two records

From this skill directory, run the following offline.

```sh
python3 -B scripts/check_flight.py --self-test
python3 -B scripts/check_flight.py
```

1. Inspect the headers, first and last timestamps and the matching portion of the two command histories. Keep each load history with its own trajectory.
2. For the prescribed path integrate signed upward air force over time by trapezoids. Compare with `m × (v_end − v_start + g × duration)`. The two impulses use N·s. Do not add nozzle reaction, floor force or weight to the air-force column.
3. For the released run, check the height, vertical speed, roll angle and roll rate against integration of that run's loads. Report how release is detected and when the record ends. Reject mismatched command histories or state disagreement.
4. Report the impulse fraction, shortfall, released angle in degrees, peak rise, final angular speed and the largest state discrepancy. Explain why a shortfall rules out support by the specified air loads and why it cannot predict an angle. Open [the schematic replay](assets/compare.html) to show the two clocks.

### Explain the result and extend it

Ask the reader to predict what changing only mass, timing or inertia would do. Keep the records intact and run these in this skill directory.

```sh
python3 -B scripts/check_flight.py --budget assets/prescribed.csv --mass 900 --gravity 9.81
python3 -B scripts/timing.py
python3 -B scripts/inertia.py --factor 1.25
python3 -B -m unittest discover -s scripts
```

* **Mass.** The same air impulse now exceeds the required impulse for the same endpoints. That is a necessary budget check. It cannot establish that the motion can be tracked.
* **Timing.** The [three synthetic inputs](assets/timing) each match the weight impulse of a stationary 10 kg body for one second at an illustrative 10 m/s². Compare maximum and final height errors. With linear interpolation an early excess produces upward travel even though the final vertical speed is zero. This free-space example has no ground.
* **Inertia.** Independently check the original angle by summing each active interval’s torque times duration times time from interval midpoint to the end, then dividing by roll inertia. Keep the same torques, release rule and end time as the original. A 25% increase in inertia reduces the angle by 20%. Identify the changed pose and feedback on the next air load as the missing evidence for a new trajectory.

These are sensitivity calculations. No new air loads are computed. To extend the physics, first demonstrate a ballistic case and a known torque pulse, then define the imposed and free coordinates, force signs, torque origin and order of exchange with a new solver. Keep commanded and delivered outlet speeds separate.

### Audit a different CSV

Follow the [column contract](references/experiment.md). Use `python3 -B scripts/check_flight.py --budget /path/to/history.csv --mass 1800 --gravity 9.81` with the actual mass and positive gravity. This check assumes a constant mass and air as the only vertical load besides gravity. Account separately for contact and any other support, or limit the record to an airborne segment and reset its clock. Report signed residual even when the required impulse is nonpositive and the fraction undefined.

Use `python3 -B scripts/timing.py --csv my-run.csv --mass 1800 --gravity 9.81` for a compatible airborne force trace whose samples represent a linearly interpolated world force. Supply the study’s mass and gravity. Compare against the requested or independently measured heights. The release case uses a different integration convention and a holding constraint. Use `check_flight.py` to verify that case.

The two archived histories are simulated. No slot-jet result or concept-car mesh is an input to this audit. Never label the short record as a landing, a six-axis prediction or a reconstruction of a real flight.
