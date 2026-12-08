"""Phase 9 - Benz Residence cinematic camera journey.

Run inside Blender (Text Editor or MCP). Builds/rebuilds the camera
"Journey | Cinematic camera" in the scene "BENZ | Phase 9 camera journey":

* key poses below are the single source of truth (edit them, re-run)
* the position follows a centripetal Catmull-Rom spline, re-timed by arc
  length with a monotone cubic so the speed eases smoothly into every
  hold ("deliberate visual pause") and never overshoots
* the camera always looks at an interpolated target with world-up Z
  (no roll, no flips); verticals are held with lens shift instead of tilt
  in the interior
* the penthouse cutaway is animated through the scene property
  ["benz_cutaway"] (0 closed, 1 open), which drives the roof and ceiling
* every frame is baked as linear keys and exported to
  public/residence/camera-journey.json in three.js (Y-up) coordinates
"""

import bpy
import json
import math
import os
from mathutils import Matrix, Vector

SCENE_NAME = "BENZ | Phase 9 camera journey"
CAM_NAME = "Journey | Cinematic camera"
FPS = 24
SENSOR_W = 36.0
ASPECT = 16 / 9
PROJECT_ROOT = r"C:\Users\admin\marketing-interior"
JSON_OUT = os.path.join(PROJECT_ROOT, "public", "residence", "camera-journey.json")

# name, frame, position, target, lens (mm), lens shift Y, is a hold/pause end
KEYS = [
    ("Wide exterior", 1, (37.5, -53.4, 10.7), (2.94, -4.6, 15.56), 33, 0.0),
    ("Wide exterior | hold", 72, (36.2, -51.6, 10.5), (2.94, -4.6, 15.4), 33, 0.0),
    ("Approach", 180, (27.5, -36.5, 9.2), (3.0, -7.0, 13.5), 35, 0.0),
    ("Facade detail", 264, (19.0, -22.5, 17.5), (3.0, -8.4, 19.5), 45, 0.0),
    ("Facade detail | hold", 324, (18.2, -21.6, 18.6), (2.8, -8.4, 20.6), 45, 0.0),
    ("Selected apartment", 420, (16.5, -23.5, 31.2), (5.6, -6.8, 30.6), 42, 0.0),
    ("Selected apartment | hold", 480, (15.6, -22.6, 31.6), (5.6, -6.6, 30.7), 42, 0.0),
    ("Cutaway reveal", 570, (12.5, -15.5, 46.5), (5.8, -0.6, 30.2), 35, 0.0),
    ("Cutaway | hold", 650, (11.6, -14.6, 46.8), (5.6, -0.4, 30.2), 35, 0.0),
    ("Descent to terrace", 740, (6.9, -15.5, 32.4), (6.6, -2.0, 30.6), 32, 0.0),
    ("Terrace threshold", 800, (6.79, -9.4, 30.72), (6.5, -2.0, 30.55), 28, -0.02),
    ("Through sliding door", 850, (6.85, -6.15, 30.6), (5.4, -1.5, 30.52), 27, -0.04),
    ("Living room", 920, (8.15, -5.75, 30.53), (3.78, -3.33, 30.53), 26, -0.048),
    ("Living room | hold", 984, (8.34, -5.88, 30.52), (3.97, -3.46, 30.52), 26, -0.048),
]

# (frame, value) for the roof / ceiling cutaway: 0 closed, 1 open
CUTAWAY_KEYS = [(1, 0.0), (490, 0.0), (565, 1.0), (660, 1.0), (725, 0.0)]

# chapters for the website timeline (marker name -> frame)
CHAPTERS = [
    ("exterior", 1), ("approach", 180), ("facade", 264), ("apartment", 420),
    ("cutaway", 570), ("terrace", 800), ("living", 920),
]


# ---------------------------------------------------------------- maths
def catmull_rom(p0, p1, p2, p3, t, alpha=0.5):
    """Centripetal Catmull-Rom between p1 and p2 (no cusps, no overshoot loops)."""
    def tj(ti, a, b):
        return ti + max((b - a).length, 1e-4) ** alpha
    t0 = 0.0
    t1 = tj(t0, p0, p1)
    t2 = tj(t1, p1, p2)
    t3 = tj(t2, p2, p3)
    u = t1 + (t2 - t1) * t
    a1 = p0 * ((t1 - u) / (t1 - t0)) + p1 * ((u - t0) / (t1 - t0))
    a2 = p1 * ((t2 - u) / (t2 - t1)) + p2 * ((u - t1) / (t2 - t1))
    a3 = p2 * ((t3 - u) / (t3 - t2)) + p3 * ((u - t2) / (t3 - t2))
    b1 = a1 * ((t2 - u) / (t2 - t0)) + a2 * ((u - t0) / (t2 - t0))
    b2 = a2 * ((t3 - u) / (t3 - t1)) + a3 * ((u - t1) / (t3 - t1))
    return b1 * ((t2 - u) / (t2 - t1)) + b2 * ((u - t1) / (t2 - t1))


def spline_point(points, u):
    """Evaluate the spline through `points` at u in [0, len-1]."""
    n = len(points)
    i = min(int(u), n - 2)
    t = u - i
    p1, p2 = points[i], points[i + 1]
    p0 = points[i - 1] if i > 0 else p1 * 2 - p2
    p3 = points[i + 2] if i + 2 < n else p2 * 2 - p1
    return catmull_rom(p0, p1, p2, p3, t)


def monotone_slopes(xs, ys, end_slope=0.0):
    """Fritsch-Carlson slopes: smooth, monotone, no overshoot."""
    n = len(xs)
    d = [(ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]) for i in range(n - 1)]
    m = [end_slope] + [0.0] * (n - 2) + [end_slope]
    for i in range(1, n - 1):
        if d[i - 1] * d[i] <= 0:
            m[i] = 0.0
        else:
            w1 = 2 * (xs[i + 1] - xs[i]) + (xs[i] - xs[i - 1])
            w2 = (xs[i + 1] - xs[i]) + 2 * (xs[i] - xs[i - 1])
            m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i])
    return m


def hermite(xs, ys, ms, x):
    if x <= xs[0]:
        return ys[0]
    if x >= xs[-1]:
        return ys[-1]
    i = max(k for k in range(len(xs) - 1) if xs[k] <= x)
    h = xs[i + 1] - xs[i]
    t = (x - xs[i]) / h
    h00 = 2 * t**3 - 3 * t**2 + 1
    h10 = t**3 - 2 * t**2 + t
    h01 = -2 * t**3 + 3 * t**2
    h11 = t**3 - t**2
    return h00 * ys[i] + h10 * h * ms[i] + h01 * ys[i + 1] + h11 * h * ms[i + 1]


def smooth(xs, ys, x):
    """Ease-in/out between keys (zero slope at every key) - for holds of a value."""
    if x <= xs[0]:
        return ys[0]
    if x >= xs[-1]:
        return ys[-1]
    i = max(k for k in range(len(xs) - 1) if xs[k] <= x)
    t = (x - xs[i]) / (xs[i + 1] - xs[i])
    t = t * t * t * (t * (t * 6 - 15) + 10)  # smootherstep
    return ys[i] + (ys[i + 1] - ys[i]) * t


def look_matrix(pos, target):
    f = (target - pos).normalized()
    up = Vector((0, 0, 1))
    r = f.cross(up)
    if r.length < 1e-6:
        r = Vector((1, 0, 0))
    r.normalize()
    u = r.cross(f)
    return Matrix(((r.x, u.x, -f.x), (r.y, u.y, -f.y), (r.z, u.z, -f.z)))


def vfov_deg(lens):
    return math.degrees(2 * math.atan((SENSOR_W / ASPECT) / 2 / lens))


def to_three(v):
    """Blender Z-up -> three.js Y-up (x, z, -y)."""
    return [round(v[0], 4), round(v[2], 4), round(-v[1], 4)]


# ---------------------------------------------------------------- build
def build():
    scene = bpy.data.scenes[SCENE_NAME]
    frames = [k[1] for k in KEYS]
    positions = [Vector(k[2]) for k in KEYS]
    targets = [Vector(k[3]) for k in KEYS]
    lenses = [float(k[4]) for k in KEYS]
    shifts = [float(k[5]) for k in KEYS]
    n = len(KEYS)

    # arc-length table of the position spline (u -> s)
    steps = 400
    table_u, table_s = [0.0], [0.0]
    prev = positions[0]
    for i in range(n - 1):
        for j in range(1, steps + 1):
            u = i + j / steps
            p = spline_point(positions, u)
            table_s.append(table_s[-1] + (p - prev).length)
            table_u.append(u)
            prev = p
    key_s = [table_s[i * steps] for i in range(n)]

    # time -> arc length (monotone cubic: eases into holds, never reverses)
    ms = monotone_slopes(frames, key_s, end_slope=0.0)

    def u_at_s(s):
        lo, hi = 0, len(table_s) - 1
        while hi - lo > 1:
            mid = (lo + hi) // 2
            if table_s[mid] < s:
                lo = mid
            else:
                hi = mid
        span = table_s[hi] - table_s[lo]
        t = 0.0 if span <= 0 else (s - table_s[lo]) / span
        return table_u[lo] + (table_u[hi] - table_u[lo]) * t

    u_keys = list(range(n))
    lens_ms = monotone_slopes(u_keys, lenses)
    shift_ms = monotone_slopes(u_keys, shifts)

    # camera object
    cam = bpy.data.objects.get(CAM_NAME)
    if cam is None:
        cam = bpy.data.objects.new(CAM_NAME, bpy.data.cameras.new(CAM_NAME))
    coll = bpy.data.collections.get("Phase 9 | Camera journey")
    if coll is None:
        coll = bpy.data.collections.new("Phase 9 | Camera journey")
    if coll.name not in scene.collection.children:
        scene.collection.children.link(coll)
    if cam.name not in coll.objects:
        coll.objects.link(cam)
    cam.animation_data_clear()
    cam.data.animation_data_clear()
    cam.data.sensor_fit = "HORIZONTAL"
    cam.data.sensor_width = SENSOR_W
    cam.data.clip_start = 0.05
    cam.data.clip_end = 1000
    cam.data.dof.use_dof = False
    cam.rotation_mode = "XYZ"

    # target helper (visual only)
    tgt = bpy.data.objects.get("Journey | Look target")
    if tgt is None:
        tgt = bpy.data.objects.new("Journey | Look target", None)
        tgt.empty_display_type = "SPHERE"
        tgt.empty_display_size = 0.3
        coll.objects.link(tgt)
    tgt.hide_render = True
    tgt.animation_data_clear()

    first, last = frames[0], frames[-1]
    samples = []
    prev_euler = None
    for f in range(first, last + 1):
        s = hermite(frames, key_s, ms, f)
        u = u_at_s(s)
        pos = spline_point(positions, u)
        look = spline_point(targets, u)
        lens = hermite(u_keys, lenses, lens_ms, u)
        shift = hermite(u_keys, shifts, shift_ms, u)
        rot = look_matrix(pos, look)
        eul = rot.to_euler("XYZ", prev_euler) if prev_euler else rot.to_euler("XYZ")
        prev_euler = eul
        cam.location = pos
        cam.rotation_euler = eul
        cam.data.lens = lens
        cam.data.shift_y = shift
        cam.keyframe_insert("location", frame=f)
        cam.keyframe_insert("rotation_euler", frame=f)
        cam.data.keyframe_insert("lens", frame=f)
        cam.data.keyframe_insert("shift_y", frame=f)
        tgt.location = look
        tgt.keyframe_insert("location", frame=f)
        cut = smooth([k[0] for k in CUTAWAY_KEYS], [k[1] for k in CUTAWAY_KEYS], f)
        samples.append((f, pos.copy(), look.copy(), lens, shift, cut))

    for idb in (cam, cam.data, tgt):
        for fc in idb.animation_data.action.layers[0].strips[0].channelbags[0].fcurves:
            for kp in fc.keyframe_points:
                kp.interpolation = "LINEAR"

    # cutaway property (scene-level, drives roof + ceiling)
    if scene.animation_data and scene.animation_data.action:
        cb = scene.animation_data.action.layers[0].strips[0].channelbags[0]
        for fc in list(cb.fcurves):
            if fc.data_path == '["benz_cutaway"]':
                cb.fcurves.remove(fc)
    for f, v in CUTAWAY_KEYS:
        scene["benz_cutaway"] = v
        scene.keyframe_insert('["benz_cutaway"]', frame=f)
    cb = scene.animation_data.action.layers[0].strips[0].channelbags[0]
    for fc in cb.fcurves:
        if fc.data_path == '["benz_cutaway"]':
            for kp in fc.keyframe_points:
                kp.interpolation = "BEZIER"
                kp.handle_left_type = kp.handle_right_type = "AUTO_CLAMPED"

    # scene timing, markers
    scene.camera = cam
    scene.frame_start, scene.frame_end = first, last
    scene.render.fps = FPS
    scene.render.resolution_x, scene.render.resolution_y = 1920, 1080
    scene.timeline_markers.clear()
    for name, f, *_ in KEYS:
        m = scene.timeline_markers.new(name, frame=f)
    scene.frame_set(first)

    # --------------------------------------------------- JSON export
    span = last - first
    data = {
        "version": 1,
        "project": "Benz Residence",
        "status": "preview - awaiting approval",
        "source": {"blend": "assets/benz-residence-camera-journey.blend",
                   "scene": SCENE_NAME, "camera": CAM_NAME},
        "coordinateSystem": "three.js Y-up, metres (blender x, z, -y)",
        "fps": FPS,
        "frameStart": first,
        "frameEnd": last,
        "durationSeconds": round((span + 1) / FPS, 3),
        "aspect": "16:9",
        "sensorWidthMm": SENSOR_W,
        "sensorFit": "horizontal",
        "fovNote": "fov is vertical degrees at 16:9 for THREE.PerspectiveCamera; "
                   "lensShiftY is Blender shift_y (fraction of the larger frame side) -> "
                   "THREE: camera.filmOffset or setViewOffset(0, shiftY*width)",
        "cutawayNote": "0 = roof/ceiling closed, 1 = open. Roof slides +Y by 7.8 m "
                       "(three.js -Z) and scales to 0 on its depth axis.",
        "chapters": [{"id": cid, "frame": f, "at": round((f - first) / span, 5)}
                     for cid, f in CHAPTERS],
        "keys": [{"name": k[0], "frame": k[1], "at": round((k[1] - first) / span, 5),
                  "position": to_three(k[2]), "target": to_three(k[3]),
                  "lensMm": k[4], "fov": round(vfov_deg(k[4]), 3),
                  "lensShiftY": k[5]} for k in KEYS],
        # every 2nd frame (plus last) in the same shape as residence/camera.json
        "camera": [],
    }
    for i, (f, pos, look, lens, shift, cut) in enumerate(samples):
        if i % 2 and f != last:
            continue
        mw = look_matrix(pos, look).to_euler("XYZ")
        data["camera"].append({
            "at": round((f - first) / span, 5),
            "frame": f,
            "position": to_three(pos),
            "target": to_three(look),
            "rotationBlenderXYZDeg": [round(math.degrees(a), 3) for a in mw],
            "fov": round(vfov_deg(lens), 3),
            "lensMm": round(lens, 3),
            "lensShiftY": round(shift, 4),
            "cutaway": round(cut, 4),
        })
    os.makedirs(os.path.dirname(JSON_OUT), exist_ok=True)
    with open(JSON_OUT, "w", encoding="utf-8") as fh:
        json.dump(data, fh, indent=1)
    print("baked", len(samples), "frames;", len(data["camera"]), "samples ->", JSON_OUT)
    return samples


samples = build()
