# Two simulations and one question

Could the calculated air loads support a prescribed airborne roll? These numerical examples use a hypothetical car. No manufacturer supplied geometry, measurements, pressure specifications or an onboard supply model. There is no manufacturer affiliation.

## What is in the data

Both runs use an 87,294-cell moving exterior mesh, constant-density air at 1.225 kg/m³ and transient RANS with the SST closure. Four broad idealized bottom outlets have a combined projected area of about 2.584 m² and a speed cap of 80 m/s relative to the body. An ideal external air supply keeps the body mass fixed at 1,800 kg. Gravity is 9.81 m/s². The assumed roll inertia is 767.775 kg·m². The fluid domain omits the road. The start height is a reference level.

The CSVs include every native 0.4 ms step after removing a common 0.48 s horizontal run-in. Both start at simulation time zero on that shifted clock. Numbers are exported from the original solver output. Pitch, yaw and lateral travel stay constrained. Forward travel and left and right outlet speeds match at every shared sample.

| Field | Meaning |
|---|---|
| t | Time after the run-in, s |
| h, v | Center rise relative to the launch datum in m and upward velocity in m/s |
| angle, omega | Signed unwrapped roll in rad and roll rate in rad/s |
| left, right | Body-relative outlet speed commands per bank, m/s |
| up | Upward air force on the body in N, including momentum, pressure and shear, excluding weight and support |
| moment | Net roll moment from the air about the center in N·m |

For new histories retain this header and units. Use finite samples, a uniform step and time starting at zero. Preserve the real endpoint velocities. Keep the sign of the load during inversion. Do not insert support already accounted for or treat floor pressure as an extra lift term.

## Prescribed path

[prescribed.csv](../assets/prescribed.csv) contains 7,801 samples over 3.12 s. The solver moves the mesh through one full turn and computes the flow. Force does not drive this motion. Initial and final vertical speeds are effectively zero, so the vertical impulse needed from the air equals weight times elapsed time. Use composite trapezoidal integration of the simulated load, including both endpoints.

| Contribution | Vertical impulse in N·s |
|---|---:|
| Discharge momentum | 30,248.119 |
| Pressure | −2,266.598 |
| Modeled shear | 1.621 |
| Total from air | 27,983.143 |
| Required | 55,092.960 |

The components are rounded independently. The CSV supplies their sum. This ratio tests support over the whole interval. Torque and phase timing govern the roll.

## Released response

[released.csv](../assets/released.csv) contains 2,162 samples on the shared clock. The original outlet commands drive a new flow solution. Height and roll respond to this second run’s computed air force and torque. The solver uses loads from the previous step. Hold at rest until the upward force reaches weight. On that first interval allow vertical motion, then enable roll. Update the two speeds using constant acceleration over each interval. Integrate rise and angle using the average of the beginning and ending speeds.

The upward air force peaks near 19.33 kN at 0.2288 s. Weight is 17.658 kN. The brief excess allows separation. Check the highest sample and the last sample at 0.8644 s. The next step would cross below the starting height, so the solver stopped. The model was still rolling at about 93°/s. The record ends before touchdown and leaves the maximum possible rotation unknown. The short record has its own loads and duration. Its angle cannot be derived from the impulse ratio on the longer path.

## Scope and provenance

The archive is a numerical audit example. It contains extracted data and a schematic plot, with no third-party geometry, recorded footage or solver installation. It supports a check of the supplied histories. Reproducing the CFD itself would additionally require meshes, boundary conditions and solver sources.

The source runs are called `liftTurnV1` and `liftTurnFreeB`. In the source project, `scripts/v3/flight_ledgers.py` verifies case hashes, sample alignment, common inputs and component sums against the native solver records. An independent surface-load audit reconstructed both original numerical reports. These are consistency checks for this experiment. They do not establish grid convergence, real vehicle performance or the feasibility of a physical supply.
