# Open Flight Lab

**Can a jet-assisted car roll over a truck and land on its wheels?** Try the guided crossing, change the thrust in midair, then inspect the air loads in a separate OpenFOAM replay.

**[Fly in your browser](https://ofl-388349168885.us-central1.run.app/)** · [Download the three-skill starter](https://github.com/whitexiao007/OFL/raw/refs/heads/main/downloads/flight-lab-skills.zip) · [Save the full offline app](https://github.com/whitexiao007/OFL/raw/refs/heads/main/downloads/open-flight-lab.html)

[![Four jets lift a concept car off the runway in the live simulation.](app/social.jpg)](https://ofl-388349168885.us-central1.run.app/)

## Take a flight

| Mode | Try this | What drives it |
|---|---|---|
| **Crossing** | Choose **Run the roll**. Hold Lift briefly, release it and watch the predicted touchdown change. A gentle landing unlocks the doors and cabin tour. | A controller requests thrust. A six-degree-of-freedom browser model computes the motion. |
| **Pilot** | Hold Lift and a roll arrow together. Switch cameras to see the four lift outlets. | Your commands, gravity, estimated air loads and wheel contact. |
| **OpenFOAM** | Jump to **Inverted**, change the slice, then inspect the floor during touchdown. Use **Pilot from here** to take control. | Recorded poses and fields from a separate simulation. Taking control starts the live model at a saved state. |

On a phone, use the on-screen controls. On a keyboard, use **W/S** for thrust and braking, **A/D** to steer, **Space** to lift, **Q/E** to roll and **↑/↓** for pitch. **P** pauses, **R** resets and **C** changes camera.

| Look inside the air system | Inspect a recorded velocity slice | See the air spread along the road |
|---|---|---|
| [![Gold internal circuit and ten outlet locations](docs/cutaway.jpg)](docs/cutaway.jpg) | [![Wireframe car inverted in the OpenFOAM replay](docs/openfoam.jpg)](docs/openfoam.jpg) | [![Floor speed footprint at liftoff](docs/floor.jpg)](docs/floor.jpg) |

This is an independent numerical experiment with a hypothetical 1,800 kg car and an external air supply. The live mist illustrates outlet activity. The colored replay fields come from computed airflow. The browser load model missed its 5% scaled error target. [How the models work and where they fall short](docs/model.md).

## Reproduce a result with a coding agent

[Download the starter ZIP](https://github.com/whitexiao007/OFL/raw/refs/heads/main/downloads/flight-lab-skills.zip), extract it and open `flight-lab/index.html`. The ZIP includes two complete example viewers from [Codex and Claude Code](starter/examples/README.md). They run offline. Open the extracted **flight-lab** folder in either agent and ask it to follow [AGENTS.md](starter/AGENTS.md).

The three skills build an original parametric car, run or replay a small jet hitting a floor, and audit two early roll experiments. In one experiment, the computed upward impulse was **50.793%** of the amount required by a prescribed path. In the other, calculated forces and torques drove height and roll. The last recorded angle was **14.259°**. [Reproduce both numbers](starter/docs/engineering-guide.md).

Allow **2–5 minutes** with saved data or **5–10 minutes** for a guided run with Python and OpenFOAM already installed. The compact exercises are independent of the detailed model and full-car replay.

## Run the full lab locally

Save [open-flight-lab.html](https://github.com/whitexiao007/OFL/raw/refs/heads/main/downloads/open-flight-lab.html) to your device and open it in a current browser with WebGL 2. If a browser shows source text, use **Save link as** or download the [repository ZIP](https://github.com/whitexiao007/OFL/archive/refs/heads/main.zip). The single HTML file includes the full viewer, car and recorded fields.

To build from source, start at the repository root with Python 3.10 or later.

```sh
python3 -B app/build.py
python3 -m http.server 8000 --bind 127.0.0.1 --directory build/site
```

Open [localhost:8000](http://localhost:8000/). The same build produces `build/open-flight-lab.html`. Use a new output directory for each build. See [build, test and hosting instructions](docs/build.md) and [download checksums](downloads/SHA256SUMS).

## Credits and reuse

The detailed car adapts the Roadster showcase by **Yipeng Gao and the 3DCodeVerse team**. The project is independent of Tesla. The car, air circuit and flight behavior are hypothetical.

* Original code and skills — [MIT](LICENSE)
* Original documentation and simulation data — [CC BY 4.0](licenses/CC-BY-4.0.txt)
* Adapted car visuals, including the images above — [CC BY-NC-SA 4.0](licenses/CC-BY-NC-SA-4.0.txt)

**The detailed car visuals are for noncommercial use.** Keep the applicable credits with copies. See [asset boundaries, sources and third-party notices](CREDITS.md) and [the starter's separate credits](starter/CREDITS.md).
