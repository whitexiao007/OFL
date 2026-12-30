# Open Flight Lab credits and license map

© 2026 whitexiao007 and Open Flight Lab contributors for original contributions. This repository combines components under different licenses. GitHub may identify only the top-level MIT file. Each component keeps the terms below, including when it is embedded in HTML, an asset pack, a ZIP or a container.

## Original contributions

| Material | Terms |
|---|---|
| Original program code, build tools, tests, shader logic, control and estimation algorithms, executable code stored in JSON, agent skills and prompt templates | [MIT](LICENSE). Keep the copyright and permission notice. |
| Original written documentation, original diagrams, computed data, saved load histories, flight records, sampled velocity and pressure fields and numerical model parameters | [Creative Commons Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/) · [local text](licenses/CC-BY-4.0.txt) |
| Original parametric concept model in the starter | See [starter credits](starter/CREDITS.md). Its generator is MIT and its supplied illustrated study and data are CC BY 4.0. |

Suggested credit for reused data or text — “Open Flight Lab, whitexiao007 and contributors, [source](https://github.com/whitexiao007/OFL), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).” Indicate what you changed. The two agent examples contain code and data under their respective licenses.

## Detailed car and derived visuals

**Roadster showcase, r01**, by **Yipeng Gao and the 3DCodeVerse team**. [Source files at the pinned revision](https://huggingface.co/datasets/3dcodeverse/3dcodeverse-awesome-showcase/tree/600cc96e3f3578b16013e50d858338e6ee145673/roadster/r01) · [showcase collection and license](https://huggingface.co/datasets/3dcodeverse/3dcodeverse-awesome-showcase).

Open Flight Lab contributors converted the detailed car for browser use, adjusted materials and lighting, and added an illustrative cabin, articulated doors, cutaway plumbing and outlet details. The vehicle geometry and its rendering are visual interpretations. They provide no proprietary dimensions or performance specifications.

The following adapted visuals carry [Creative Commons Attribution–NonCommercial–ShareAlike 4.0 International](https://creativecommons.org/licenses/by-nc-sa/4.0/) · [local text](licenses/CC-BY-NC-SA-4.0.txt).

* The detailed vehicle in [TrackD.glb](app/src/web/v3/crossing/car/TrackD.glb), its adapted visual elements, the [mesh pieces](app/src/exports/lift/site/assets/) and the [outline](app/src/web/v3/data/outline.bin).
* The car as rendered, including the [preview](app/social.jpg) and the car images in [docs](docs/).
* The same visual content inside the full hosted and offline viewer.

When sharing these visuals, give credit to the original creators, link to the source and license, keep notices, and indicate your changes. Use them only for noncommercial purposes. Share adapted visuals under the same license. If your use requires rights outside these terms, obtain permission or replace those assets. The detailed car is absent from the three-skill starter.

## Third-party software and references

* [Three.js r180](https://github.com/mrdoob/three.js/tree/r180) and its add-ons power the full 3D viewer. [MIT notice](licenses/threejs-MIT.txt).
* [@noble/hashes](https://github.com/paulmillr/noble-hashes) by Paul Miller supplies the bundled fallback for checking file integrity. [MIT notice](licenses/noble-hashes-MIT.txt).
* The [starter credits](starter/CREDITS.md) cover the independent concept geometry, public video references and the research workflow inspiration from [AI-CFD-Scientist](https://github.com/csml-rpi/AI-CFD-Scientist). No YouTube footage is included.
* OpenFOAM produced the numerical records. The optional starter solver and container base image are separate software with their own terms. No OpenFOAM installation is bundled here.

This is an independent, noncommercial research demo. No Tesla affiliation, endorsement or access to proprietary engineering plans is claimed. Product names and marks belong to their respective owners.
