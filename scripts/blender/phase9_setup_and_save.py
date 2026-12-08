"""Headless Phase 9 setup.

blender -b assets/benz-residence-cinematic-lighting.blend --python scripts/blender/phase9_setup_and_save.py

1. creates scene "BENZ | Phase 9 camera journey" (linked copy of the golden-hour scene)
2. replaces the cutaway roof / ceiling actions with drivers on the active scene's
   ["benz_cutaway"] property (old actions kept with fake users; the old
   Benz Residence 1-121 timing is re-created on that scene's property)
3. runs phase9_camera_journey.py (bake + JSON export)
4. checks camera clearance against geometry
5. saves assets/benz-residence-camera-journey.blend (source file untouched)
"""
import bpy, os, math
from mathutils import Vector

ROOT = r"C:\Users\admin\marketing-interior"
SRC_SCENE = "BENZ | Golden hour exterior"
NEW_SCENE = "BENZ | Phase 9 camera journey"
OUT = os.path.join(ROOT, "assets", "benz-residence-camera-journey.blend")

src = bpy.data.scenes[SRC_SCENE]
if NEW_SCENE in bpy.data.scenes:
    new = bpy.data.scenes[NEW_SCENE]
else:
    new = src.copy()
    new.name = NEW_SCENE
    if new.animation_data:
        new.animation_data_clear()
new.use_fake_user = True  # headless: a scene with no window would be dropped on save
print("scene objects:", len(src.objects), "->", len(new.objects))
bpy.context.window_manager  # noqa
if bpy.context.window:
    bpy.context.window.scene = new

# ---- cutaway drivers
for s in bpy.data.scenes:
    s["benz_cutaway"] = 0.0
    s.id_properties_ui("benz_cutaway").update(
        min=0.0, max=1.0, description="Penthouse cutaway: 0 closed, 1 open")
for n in ("Benz cutaway roof", "Ceiling carrier synchronized to the exterior cutaway"):
    o = bpy.data.objects[n]
    if o.animation_data and o.animation_data.action:
        o.animation_data.action.use_fake_user = True
        o.animation_data.action = None
    o.location = (6.15, -0.8, 32.1)
    o.scale = (1, 1, 1)
    o.rotation_euler = (0, 0, 0)
    for path, idx, expr in (("location", 1, "-0.8 + 7.8*c"),
                            ("scale", 1, "max(0.0, 1.0 - c)")):
        try:
            o.driver_remove(path, idx)
        except Exception:
            pass
        d = o.driver_add(path, idx).driver
        d.type = "SCRIPTED"
        v = d.variables.new()
        v.name = "c"
        v.type = "CONTEXT_PROP"
        v.targets[0].context_property = "ACTIVE_SCENE"
        v.targets[0].data_path = '["benz_cutaway"]'
        d.expression = expr

br = bpy.data.scenes.get("Benz Residence")
if br:
    for f, val in ((1, 0), (49, 0), (69, 1), (95, 1), (110, 0)):
        br["benz_cutaway"] = float(val)
        br.keyframe_insert('["benz_cutaway"]', frame=f)

# ---- journey bake + JSON
ns = {"__name__": "phase9"}
exec(compile(open(os.path.join(ROOT, "scripts", "blender", "phase9_camera_journey.py"),
                  encoding="utf-8").read(), "phase9_camera_journey.py", "exec"), ns)
samples = ns["samples"]

# ---- clearance: shortest ray hit in 26 directions around the camera
dirs = []
for x in (-1, 0, 1):
    for y in (-1, 0, 1):
        for z in (-1, 0, 1):
            if x or y or z:
                dirs.append(Vector((x, y, z)).normalized())
cam = bpy.data.objects["Journey | Cinematic camera"]
g = bpy.data.objects.get("Terrace to living room and gallery")
if g:
    print("GUIDE", g.type, "hide_render", g.hide_render,
          "bevel", getattr(g.data, "bevel_depth", None), [c.name for c in g.users_collection])
# only geometry that renders counts for clipping
hidden = [o for o in new.objects if o.hide_render and not o.hide_viewport and o.type != "CAMERA"]
for o in hidden:
    o.hide_viewport = True
worst = []
check = [f for f in range(new.frame_start, new.frame_end + 1)
         if f % 4 == 0 or f >= 760]
for f in check:
    new.frame_set(f)
    dg = bpy.context.evaluated_depsgraph_get()
    p = cam.matrix_world.translation.copy()
    best = (9.0, None)
    for d in dirs:
        hit, loc, _n, _i, obj, _m = new.ray_cast(dg, p, d, distance=9.0)
        if hit and (loc - p).length < best[0]:
            best = ((loc - p).length, obj.name)
    worst.append((round(best[0], 3), f, best[1]))
for o in hidden:
    o.hide_viewport = False
worst.sort()
print("CLEARANCE closest 12:", worst[:12])
for f in (1, 300, 450, 600, 760, 800, 840, 880, 984):
    new.frame_set(f)
    print("frame", f, "cutaway", round(new["benz_cutaway"], 2),
          "roof y", round(bpy.data.objects["Benz cutaway roof"].matrix_world.translation.y, 2))

new.frame_set(new.frame_start)
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=OUT, compress=False, copy=False)
print("SAVED", OUT)
