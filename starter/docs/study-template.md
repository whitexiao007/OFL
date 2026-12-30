# One change, one decision

Copy this sheet to a new study folder. Complete the first section **before** generating an outcome. Use “unknown” where a value is unavailable. For a small check, a sentence per item is enough.

## Before calculation

| Item | Record |
|---|---|
| Question | What could this test disprove? Which observable will decide? |
| Baseline | Source edition, input identifiers, file digests, units and valid domain |
| One change | Value, rationale and the parameters that must remain fixed |
| Source of each input | Measurement with uncertainty, direct observation, assumption, recorded simulation, fitted estimate or synthetic example |
| Physics | Body, axis, origin, mass, inertia, gravity, frame conversions and time convention |
| Direction of coupling | Prescribed coordinates, load-driven coordinates, contacts, external support, controller and feedback interval |
| Controls | Analytical answer or independent reconstruction, rest case, expected sign and deliberate failure |
| Comparison | Sample times, shared domain, normalizing scale, error metric and threshold with justification |
| Independence | Which cases, views or cycles must stay excluded until the model is fixed? |
| Run request | Authorized local work, solver version, hardware, time and disk caps, failed-run policy |
| Stop rule | What result or numerical problem ends the test? What evidence is needed to resume? |

## After calculation

* Record the executable command, mode, versions, elapsed time and peak disk use. Include setup separately. Keep raw output and the first failure.
* Report the baseline and variant on the same scale, signed change, error bars or sensitivity where possible, worst discrepancy and coverage. Identify anything the calculation could not observe.
* Point to the raw evidence, calculation, plot and independent check. Include one actual timestamp, force or coordinate a reviewer can trace.
* Decide whether the original criterion passed, failed or remains unresolved. Explain how far the result may be generalized.
* Give the next person one falsifiable follow-up and the input needed to attempt it. Keep any revised success criterion in a **new** study.

## Example of a defensible handoff

The synthetic early and late pulses each provide 100 N·s, exactly enough to return a 10 kg test mass to rest after one second at 10 m/s². From zero initial speed, integrating linearly interpolated force gives +0.75 m and −0.75 m of vertical travel. Both miss the stationary target. The inclusion of a floor would change the conditions, so a contact test needs a separate model and decision rule.
