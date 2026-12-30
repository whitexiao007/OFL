---
name: build-concept-car
description: Turn permitted reference views into an original parametric concept car, inspect the car in an offline 3D viewer, and export distinct display, computational and collision meshes. Use for visual reconstruction, geometry quality checks and optional Blender or GLB export.
---

# Build a concept car

Start with the [six source videos and observation log](references/video-notes.md) if the user asks about the visible features. Record which parts were observed, inferred or freely chosen. The supplied example runs without a video service, Blender, downloads or a graphics card.

### Build and check

Run these commands from the directory containing this skill, using a new directory for each variant.

```sh
python3 -B scripts/build.py --out study
python3 -B -m unittest discover -s scripts
```

1. Open `study/index.html`. Orbit and inspect the sides, rear and underside. Compare the four bottom, four rear and two side markers against the observation log. Review the negative space around wheels, glass and trim. Turn on **Hull only** to see what the simplified surface omits.
2. Read `study/geometry.json`. Report axes, bounds, signed volume and triangle counts. The default envelope spans 4.4 by 1.9 m and extends from 0.15 to 1.30 m above the datum. Those are illustrative inputs. The overall display includes wheels and accents outside that envelope.
3. Choose the correct output. The overlapping parts of `display.obj` and `display.mtl` are visual. `collision.obj` is a box around the envelope. `envelope.stl` is a closed body surface in metres with no cutouts. Treat it as a candidate for further meshing. The checks exercise connectivity, signed volume, edges and winding. Investigate self-intersections, volume mesh quality and boundary patches separately before CFD.
4. To test sensitivity, change one dimension in a new run. Try `python3 -B scripts/build.py --length 4.65 --out longer`. The supported ranges in metres are length 4.0–5.0, width 1.7–2.1 and roof height 1.15–1.50. Check which features remained fixed in size. Refuse invalid or missing scales for a measured reconstruction.

### Optional editable scene

Use an isolated Blender process with the built-in glTF exporter. The example was tested with Blender 4.0.2. Choose an unused scene folder and close any prior test process. This creates an editable project and a car-only GLB without rendering a movie.

```sh
blender --background --factory-startup -t 1 --python-exit-code 1 --python scripts/blender_export.py -- study/model.json scene
python3 -B scripts/check_glb.py study/model.json scene
```

Inspect the per-part names, triangle counts and the Y-up GLB convention. The checker compares every decoded triangle with the registered geometry after conversion from (x, y, z) to (x, z, −y). Keep the original Z-up SI mesh for numerical use. Stop on any missing object, scene-only light in the GLB or failed export. The concept is independent of the recorded vehicle runs.

### Continue from a new view

For a fresh design, select at least two distinct reference views. Add permitted observations to a separate copy of the observation log. Fit the silhouette against one and judge the other without changing the camera to hide discrepancies. Use image ratios until a known scale and perspective permit a dimensional estimate. Separate exterior, cabin, hinge motion and numerical envelope. For a door variant, check sweep clearance at multiple angles before changing the whole scene. For a fluid study, identify the surface that retains each opening and report its actual patch area after meshing. Paint, trim and visible mist cannot supply boundary conditions.
