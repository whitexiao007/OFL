# Where the design came from

The [Roadster showcase](https://huggingface.co/datasets/3dcodeverse/3dcodeverse-awesome-showcase/tree/600cc96e3f3578b16013e50d858338e6ee145673/roadster/r01) by Yipeng Gao and the [3DCodeVerse team](https://github.com/gaoypeng/3dcodeverse) inspired the idea of building a car in code. This small generator constructs a new concept from cross-sections and primitives. Its only inputs are dimensions and code. The separate Flight Lab has a much more detailed model.

### A viewing guide

These six videos informed the wider project. Play the originals at normal speed before inspecting a frame. The times refer to playback in that particular edit. The links are optional and none of the tools downloads media.

| Original video | Where to look | What it informed |
|---|---|---|
| [Tesla · Roadster · The Last Best Driver’s Car](https://www.youtube.com/watch?v=cvKIR-c1SsU&t=59s) | 0:59.52 and 1:04.56 | The rear light strip and four circular features. The apparent spacing changes with the camera. |
| [Tesla · The Ramp](https://www.youtube.com/watch?v=7p5LxFdc-Qg&t=9s) | 0:09.84–0:11.18 | Silhouette in profile and then from underneath. The bright streams overlap near the road. This is the ramp sequence in the original 3DCodeVerse comparison. |
| [Tesla · The Kickflip](https://www.youtube.com/watch?v=r5vsHHPVhJg&t=32s) | 0:32.37–0:32.49, 0:34.54–0:34.87 and 0:40.42–0:40.71 | Four downward columns, a growing floor cloud and lateral streaks. The crossing and changing direction motivate the audit. Visible mist cannot tell us the valve schedule. |
| [DragTimes · Roadster walkthrough](https://www.youtube.com/watch?v=_lq-DpCE9rU&t=560s) | 9:20–9:26, 9:33–9:36 and [16:02 onward](https://www.youtube.com/watch?v=_lq-DpCE9rU&t=962s) | The shoulder, lifting door and glazing, wheels and interior informed the detailed Flight Lab. This starter simplifies the cabin to a canopy. |
| [WHAT’S INSIDE? FAMILY · Inside Flying Tesla Roadster](https://www.youtube.com/shorts/sF7O1-o1XqU) | 0:02.10 and 0:05.47 | The exhibit screen uses gold and silver to distinguish internal parts. Gold is a visual cue here. Pipe routing, metallurgy and pressure remain unknown. |
| [Gonzalo Espinoza · Tesla Roadster Flying Car!!](https://www.youtube.com/shorts/_kTvhW9tUns) | 0:04.26–0:05.41 | Secondary view of the jump and a cut to a new angle. Keep this clock separate from Tesla’s edit. |

YouTube returned the title and uploader for all six IDs on 30 December 2026. Availability may change. All video, stills, sound and branding remain with their owners. This repository contains no copies. This is an independent hypothetical study with no manufacturer affiliation.

### Use the method on a different vehicle

1. Begin with an authorized reference or your own footage. Record the source, rights, timestamp, shot and a feature you can see in [observations.csv](observations.csv). If viewing is unavailable, ask for an authorized frame or mark the observation unavailable.
2. Pick one clear profile and one three-quarter view. Set aside a rear and an overhead or underside view before making changes. For a new source, compare a second photograph only if the variant, viewing direction and landmark agree. Credit the original source of a search result.
3. Estimate screen-space proportions in a nearly side-on shot. Measure axle-centre separation and visible bumper separation on the same axis. Record a pixel uncertainty for each landmark. With separations `a,b` and per-landmark uncertainty `e`, bound the ratio by `(a−2e)/(b+2e)` and `(a+2e)/(b−2e)` when both denominators are positive. Perspective and lens bias remain. Without a calibrated reference, metric dimensions are assumptions.
4. Change one station, inspect both design views and log what got worse. Compare the two reserved views without refitting. If they lead to changes, mark them as development views and set aside new ones. Keep mismatches visible.
5. A model may match an outline with incorrect depth, surface normals or underside geometry. Check the separate hull and record missing details independently. Never infer a mass flow, pressure or force from plume brightness.

The supplied dimensions were chosen to demonstrate the code. There is no calibrated fit or held-out image accuracy claim for this miniature.
