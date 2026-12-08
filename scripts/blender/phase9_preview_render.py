"""Low-resolution preview of the Phase 9 camera journey (not a final render).

blender -b assets/benz-residence-camera-journey.blend -S "BENZ | Phase 9 camera journey" \
        --python scripts/blender/phase9_preview_render.py -- [step]

Renders EEVEE at 640x360, every `step` frames (default 1) with matching
frame_step so playback speed stays correct, to an H.264 MP4. The .blend is not saved.
"""
import bpy, os, sys

ROOT = r"C:\Users\admin\marketing-interior"
OUT_DIR = os.path.join(ROOT, "assets", "camera-journey-previews")
os.makedirs(OUT_DIR, exist_ok=True)
args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
step = int(args[0]) if args else 1

sc = bpy.context.scene
r = sc.render
for eng in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
    try:
        r.engine = eng
        break
    except TypeError:
        pass
try:
    sc.eevee.taa_render_samples = 12
    sc.eevee.use_shadows = True
    sc.eevee.use_raytracing = False
except AttributeError:
    pass
r.resolution_x, r.resolution_y, r.resolution_percentage = 640, 360, 100
r.frame_map_old = r.frame_map_new = 100
sc.frame_step = step
r.fps = 24 // step if 24 % step == 0 else 24
r.use_stamp = True
r.use_stamp_frame = True
r.use_stamp_marker = True
r.use_stamp_date = r.use_stamp_time = r.use_stamp_render_time = False
r.use_stamp_camera = r.use_stamp_lens = True
r.use_stamp_scene = r.use_stamp_filename = r.use_stamp_memory = False
r.use_stamp_hostname = False
r.stamp_font_size = 11

ims = r.image_settings
try:
    ims.media_type = "VIDEO"
except Exception:
    pass
ims.file_format = "FFMPEG"
r.ffmpeg.format = "MPEG4"
r.ffmpeg.codec = "H264"
r.ffmpeg.constant_rate_factor = "MEDIUM"
r.ffmpeg.gopsize = 12
r.filepath = os.path.join(OUT_DIR, "phase9-journey-preview-640x360_")
print("engine", r.engine, "step", step, "->", r.filepath)
bpy.ops.render.render(animation=True)
print("PREVIEW DONE")
