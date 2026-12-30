# blender_export.py
import bpy, addon_utils, json, math, os, sys
from mathutils import Vector

if not bpy.app.background:
    raise RuntimeError(
        "Use a separate Blender background process with --factory-startup"
    )

args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
if len(args) != 2:
    raise SystemExit("usage: blender ... -- blender_export.py model.json NEW_FOLDER")
src, out = os.path.abspath(args[0]), os.path.abspath(args[1])
if os.path.lexists(out):
    raise FileExistsError("refusing existing output path: " + out)
with open(src, encoding="utf-8") as f:
    model = json.load(f)
parts = model["parts"]
names = [p["name"] for p in parts]
if len(set(names)) != len(names):
    raise ValueError("part names must be unique")
os.mkdir(out)  # parent directory must already exist

bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete(use_global=False)
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"
scene.unit_settings.scale_length = 1.0


def linear_hex(s):
    if len(s) != 7 or not s.startswith("#"):
        raise ValueError("expected #RRGGBB: " + s)
    vals = [int(s[i : i + 2], 16) / 255.0 for i in (1, 3, 5)]
    return [
        v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in vals
    ] + [1.0]


meshes, lo, hi = [], Vector((1e30,) * 3), Vector((-1e30,) * 3)
for p in parts:
    me = bpy.data.meshes.new(p["name"])
    me.from_pydata(p["vertices"], [], p["faces"])
    me.update()
    ob = bpy.data.objects.new(p["name"], me)
    scene.collection.objects.link(ob)
    rgba = linear_hex(p["color"])
    mat = bpy.data.materials.new(p["name"] + "_mat")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = rgba
    glass = "glass" in p["name"].lower()
    tire = p["name"].startswith("wheel_")
    bsdf.inputs["Metallic"].default_value = 0.0 if glass or tire else 0.85
    bsdf.inputs["Roughness"].default_value = 0.76 if tire else 0.14 if glass else 0.28
    if p["name"].endswith("_rim"):
        bsdf.inputs["Emission Color"].default_value = rgba
        bsdf.inputs["Emission Strength"].default_value = 2.5
    ob.data.materials.append(mat)
    meshes.append(ob)
    for v in p["vertices"]:
        for i in range(3):
            lo[i], hi[i] = min(lo[i], v[i]), max(hi[i], v[i])

center, radius = (lo + hi) * 0.5, (hi - lo).length * 0.5
target = center
world = bpy.data.worlds.new("StudioWorld")
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (
    0.055,
    0.065,
    0.085,
    1,
)
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.4
scene.world = world
for name, offset, energy, size in [
    ("Key", (1.5, 1.8, 3.0), 1800, 4.0),
    ("Fill", (-2.0, -1.5, 2.0), 1100, 5.0),
    ("Rim", (-1.0, 2.5, 2.8), 1400, 3.0),
]:
    ld = bpy.data.lights.new(name, "AREA")
    ld.energy, ld.shape, ld.size = energy, "DISK", size * max(1.0, radius)
    lo_ob = bpy.data.objects.new(name, ld)
    scene.collection.objects.link(lo_ob)
    lo_ob.location = center + Vector(offset) * max(1.0, radius)
    lo_ob.rotation_euler = (center - lo_ob.location).to_track_quat("-Z", "Y").to_euler()

cam_data = bpy.data.cameras.new("Camera")
cam = bpy.data.objects.new("Camera", cam_data)
scene.collection.objects.link(cam)
cam_data.lens, cam_data.sensor_width = 50.0, 36.0
scene.render.resolution_x, scene.render.resolution_y = 1600, 900
scene.render.resolution_percentage = 100
fov_x = 2 * math.atan(cam_data.sensor_width / (2 * cam_data.lens))
fov_y = 2 * math.atan((cam_data.sensor_width * 9 / 16) / (2 * cam_data.lens))
dist = radius / math.sin(min(fov_x, fov_y) / 2) * 1.2
cam.location = center + Vector((1.25, 1.5, 0.85)).normalized() * dist
cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
scene.camera = cam

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out, "concept.blend"))
addon_utils.enable("io_scene_gltf2", default_set=False)
bpy.ops.object.select_all(action="DESELECT")
for ob in meshes:
    ob.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
glb = os.path.join(out, "concept.glb")
res = bpy.ops.export_scene.gltf(
    filepath=glb,
    export_format="GLB",
    use_selection=True,
    export_cameras=False,
    export_lights=False,
    export_yup=True,
)
if "FINISHED" not in res or not os.path.isfile(glb):
    raise RuntimeError("glTF export failed: %r" % (res,))
