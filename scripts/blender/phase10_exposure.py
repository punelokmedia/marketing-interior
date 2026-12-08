"""Phase 10: exposure ramp for the journey (golden-hour lighting is set for the
exterior; the interior needs ~+1.5 EV). Keys scene.view_settings.exposure,
saves the journey .blend, then renders two quick low-res checks.

blender -b assets/benz-residence-camera-journey.blend -S "BENZ | Phase 9 camera journey" \
        --python scripts/blender/phase10_exposure.py -- [interiorEV]
"""
import bpy, os, sys

ROOT = r"C:\Users\admin\marketing-interior"
args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
EV = float(args[0]) if args else 1.5
sc = bpy.context.scene
vs = sc.view_settings

if sc.animation_data and sc.animation_data.action:
    for layer in sc.animation_data.action.layers:
        for strip in layer.strips:
            for cb in strip.channelbags:
                for fc in list(cb.fcurves):
                    if fc.data_path == "view_settings.exposure":
                        cb.fcurves.remove(fc)

# exterior and cutaway at 0 EV; ramp while crossing the terrace into the room
for frame, ev in ((1, 0.0), (790, 0.0), (870, EV), (sc.frame_end, EV)):
    vs.exposure = ev
    sc.keyframe_insert("view_settings.exposure", frame=frame)
vs.exposure = 0.0
print("exposure keys set, interior EV", EV, flush=True)

bpy.ops.wm.save_mainfile()
print("SAVED", bpy.data.filepath, flush=True)

out = os.path.join(ROOT, "assets", "camera-journey-previews")
os.makedirs(out, exist_ok=True)
r = sc.render
r.engine = "CYCLES"
sc.cycles.device = "CPU"
sc.cycles.samples = 16
sc.cycles.use_denoising = True
r.resolution_x, r.resolution_y, r.resolution_percentage = 640, 360, 100
r.use_persistent_data = True
r.image_settings.file_format = "PNG"
for f in (860, 920):
    sc.frame_set(f)
    r.filepath = os.path.join(out, f"exposure-check-f{f}.png")
    bpy.ops.render.render(write_still=True)
    print("CHECK", f, flush=True)
print("DONE", flush=True)
