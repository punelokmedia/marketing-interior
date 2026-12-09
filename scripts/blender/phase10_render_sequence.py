"""Phase 10 - render the authored camera journey as a web image sequence.

blender -b assets/benz-residence-camera-journey.blend -S "BENZ | Phase 9 camera journey" \
        --python scripts/blender/phase10_render_sequence.py -- STEP WIDTH SAMPLES [ONLY]

* renders every STEP-th journey frame with Cycles at WIDTH x WIDTH*9/16
* PNG masters go to assets/journey-frames/<WIDTH>-<SAMPLES>spp-v2/f0001.png ...
* resumable: frames that already exist are skipped, so it can be stopped
  and restarted at any time (and run with a larger STEP first, then a
  smaller one to fill in between)
* ONLY (optional) = comma separated journey frame numbers to render (timing tests)
The .blend file is never saved by this script.
"""
import bpy, os, sys, time
from pathlib import Path
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
STEP = int(args[0]) if len(args) > 0 else 4
WIDTH = int(args[1]) if len(args) > 1 else 1280
SAMPLES = int(args[2]) if len(args) > 2 else 96
ONLY = [int(x) for x in args[3].split(",")] if len(args) > 3 and args[3] else None

sc = bpy.context.scene
if sc.name != "BENZ | Phase 9 camera journey" or not sc.camera:
    raise RuntimeError("Select the authored Phase 9 camera journey scene before rendering.")
if STEP < 1 or WIDTH < 1 or SAMPLES < 1 or any(
    not sc.frame_start <= frame <= sc.frame_end for frame in (ONLY or [])
):
    raise ValueError("Use positive render settings and frame numbers within the active journey.")
r = sc.render
r.engine = "CYCLES"
cy = sc.cycles
cy.device = "CPU"
cy.samples = SAMPLES
cy.use_adaptive_sampling = True
cy.adaptive_threshold = 0.015
cy.use_denoising = True
try:
    cy.denoiser = "OPENIMAGEDENOISE"
except TypeError:
    pass
cy.max_bounces = 12
cy.diffuse_bounces = 6
cy.glossy_bounces = 6
cy.transmission_bounces = 6
cy.transparent_max_bounces = 8
cy.caustics_reflective = cy.caustics_refractive = False
cy.blur_glossy = 0.5
r.use_persistent_data = True          # keep BVH/textures between frames
r.threads_mode = "AUTO"
r.resolution_x = WIDTH
r.resolution_y = round(WIDTH * 9 / 16)
r.resolution_percentage = 100
r.use_stamp = False
r.film_transparent = False
ims = r.image_settings
try:
    ims.media_type = "IMAGE"
except Exception:
    pass
ims.file_format = "PNG"
ims.color_mode = "RGB"
ims.color_depth = "8"
ims.compression = 15

def area_fill(name, size, position, target):
    light = bpy.data.lights.new(name, "AREA")
    light.shape = "DISK"
    light.size = size
    light.energy = 0.0
    fill = bpy.data.objects.new(name, light)
    sc.collection.objects.link(fill)
    fill.location = position
    fill.rotation_euler = (Vector(target) - fill.location).to_track_quat("-Z", "Y").to_euler()
    return light


# Match broad daylight from the open roof and terrace glazing.
cutaway_fill = area_fill("Cutaway | overhead daylight fill", 8.0,
                         (6.0, -0.6, 36.5), (6.0, -0.6, 29.0))
terrace_fill = area_fill("Entry | reflected terrace daylight", 2.2,
                         (7.5, -5.0, 31.1), (4.1, -1.0, 29.5))

out_dir = os.path.join(ROOT, "assets", "journey-frames", f"{WIDTH}-{SAMPLES}spp-v2")
os.makedirs(out_dir, exist_ok=True)
frames = ONLY or list(range(sc.frame_start, sc.frame_end + 1, STEP))
if not ONLY and frames[-1] != sc.frame_end:
    frames.append(sc.frame_end)

print(f"RENDER {len(frames)} frames step={STEP} {r.resolution_x}x{r.resolution_y} samples={SAMPLES}", flush=True)
for f in frames:
    path = os.path.join(out_dir, f"f{f:04d}.png")
    if os.path.exists(path) and os.path.getsize(path) > 0:
        continue
    t = time.time()
    sc.frame_set(f)
    cutaway_fill.energy = 1000.0 * float(sc.get("benz_cutaway", 0.0)) ** 2
    entry = max(0.0, min(1.0, (f - 790) / 80))
    terrace_fill.energy = 100.0 * entry ** 2 * (3.0 - 2.0 * entry)
    temporary = os.path.join(out_dir, f"f{f:04d}.partial.png")
    r.filepath = temporary
    bpy.ops.render.render(write_still=True)
    os.replace(temporary, path)
    print(f"FRAME {f} {time.time() - t:.1f}s", flush=True)
print("RENDER DONE", flush=True)
