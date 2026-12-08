"""Phase 10 - render the approved camera journey as a web image sequence.

blender -b assets/benz-residence-camera-journey.blend -S "BENZ | Phase 9 camera journey" \
        --python scripts/blender/phase10_render_sequence.py -- STEP WIDTH SAMPLES [ONLY]

* renders every STEP-th journey frame with Cycles at WIDTH x WIDTH*9/16
* PNG master frames go to assets/journey-frames/<WIDTH>/f0001.png ...
* resumable: frames that already exist are skipped, so it can be stopped
  and restarted at any time (and run with a larger STEP first, then a
  smaller one to fill in between)
* ONLY (optional) = comma separated journey frame numbers to render (timing tests)
The .blend file is never saved by this script.
"""
import bpy, os, sys, time

ROOT = r"C:\Users\admin\marketing-interior"
args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
STEP = int(args[0]) if len(args) > 0 else 4
WIDTH = int(args[1]) if len(args) > 1 else 1280
SAMPLES = int(args[2]) if len(args) > 2 else 48
ONLY = [int(x) for x in args[3].split(",")] if len(args) > 3 and args[3] else None

sc = bpy.context.scene
r = sc.render
try:
    r.engine = "CYCLES"
except TypeError as e:
    print("engine error", e)
cy = sc.cycles
cy.device = "CPU"
cy.samples = SAMPLES
cy.use_adaptive_sampling = True
cy.adaptive_threshold = 0.03
cy.use_denoising = True
try:
    cy.denoiser = "OPENIMAGEDENOISE"
except TypeError:
    pass
cy.max_bounces = 6
cy.diffuse_bounces = 3
cy.glossy_bounces = 3
cy.transmission_bounces = 6
cy.transparent_max_bounces = 8
cy.caustics_reflective = cy.caustics_refractive = False
cy.blur_glossy = 1.0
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

out_dir = os.path.join(ROOT, "assets", "journey-frames", str(WIDTH))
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
    r.filepath = path
    bpy.ops.render.render(write_still=True)
    print(f"FRAME {f} {time.time() - t:.1f}s", flush=True)
print("RENDER DONE", flush=True)
