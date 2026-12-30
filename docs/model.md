# Follow the force, then the picture

A perfect roll on screen tells you very little about the forces. Start by asking what set the path, how the controller chose its commands and which loads moved the car.

## Crossing and Pilot

| Lift off | Settle on four wheels | Enter the cabin |
|---|---|---|
| ![Four underbody jets raise the car](lift.jpg) | ![Both doors open after a gentle landing](arrival.jpg) | ![The camera enters the illustrative interior](cabin.jpg) |

These are captures of the browser app at phone width. In the middle image, the inspection camera holds the car still while the readout preserves its 13.9 m/s rollout speed.

The browser integrates translation and rotation for a hypothetical 1,800 kg body. Each step combines gravity, wheel contact, and an air load estimated from the state and ten delivered outlet speeds. The [plant](../app/src/web/v3/plant.mjs) uses a momentum estimate and a small fitted [load correction](../app/src/web/v3/loads.json). The [guide](../app/src/web/v3/director.mjs) in Crossing adjusts the outlet commands to follow a plan. Pilot gives you direct control.

Try the same launch twice. On the second, hold Lift briefly. Compare the height, forecast, outlet bars and time to settle. The guide has finite authority. A long interruption can cause a hard landing or take the car outside the contact model. The truck marks clearance and has no crash model. A successful touchdown unlocks an inspection view that holds the pose while you look inside.

* The ten outlets comprise four lift outlets, four at the rear and two at the sides. The hardware and gold piping are illustrative. The model assumes an external supply and tracks estimated air consumption. It does not establish onboard storage capacity or propulsion feasibility.
* The [mist](../app/src/web/v3/mist.mjs) follows outlet activity. It is a display effect. It cannot be read as a speed, pressure or turbulence measurement.
* The reduced model missed the project’s 5% scaled load error target. Controller recovery measures performance within this simulation. It cannot validate the real vehicle or the load model independently.

## OpenFOAM

This tab plays a separate **6.16 s recorded calculation**. During that calculation, the six-degree-of-freedom body and a compressible unsteady RANS flow solver exchanged motion and loads at 50 µs intervals. The guide proposed outlet commands. Calculated air forces and moments drove the body and its changed pose affected subsequent flow. There was no additional lift term. The public viewer reads a subset of that calculation.

| View | What the release contains | Interpretation |
|---|---|---|
| [Motion](../app/src/web/v3/data/liftV3FullFlight.json) | 3,081 states at 2 ms intervals | Position, orientation, velocities, ten outlets and sampled loads. The display samples omit intermediate integration steps. |
| [Flight slices](../app/src/web/v3/data/sections.json) | 157 field times, three 121 × 65 sections per time | Center and two offset planes. The field time can differ from the motion time. Bright areas can reach the color limit. |
| [Liftoff](../app/src/web/v3/data/liftV3Launch050.json) | 50 near-floor maps, 0.008–0.400 s | Switch between speed in the cell adjacent to the road and gauge pressure. |
| [Touchdown](../app/src/web/v3/data/liftV3Coast050.json) | 260 near-floor maps, 4.088–6.160 s | The same two quantities during the return. The floor force and the air force on the vehicle are separate. |

The simulation used separate domains for launch, free air and return. At 0.40 and 4.08 s the body state continued and the flow restarted. The middle domain had no road. The truck was outside the CFD model. The near-floor mesh used 0.10 m of additional clearance and the display projects its footprint onto the visible road. Treat fine details near the stage changes and ground cautiously.

Choosing **Pilot from here** copies the nearest saved state into the browser model. Your next command changes the live path. The archived fields stay fixed. This distribution contains the playback data, without full native case trees or a browser CFD solver.

## Why the starter roll looks different

The [starter](../starter/README.md) contains two **earlier** experiments with different conditions from the flight above. First, the solver followed a prescribed path. Integrating signed upward air force gave 27,983.143 N·s against 55,092.960 N·s required. Then a separate calculation let height and roll respond to air loads while forward travel remained constrained. It recorded 14.259° at 0.8644 s. The record ends there while the car is still turning. It gives no landing angle.

Read the [impulse derivation and torque checks](../starter/docs/engineering-guide.md) before comparing them. The separate slot-jet exercise demonstrates solver controls and sensitivity. It gives no direct estimate of lift for this car.

[Back to Open Flight Lab](../README.md) · [Credits and data reuse](../CREDITS.md)
