"""Build the Blender edit from the same camera marks as the scroll player.

Run inside Blender with the photographic master already open. The original
project is kept as the source, and the camera edit is saved as a separate file.
"""
import ast
import math
import re
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
HERO = ROOT / "app/components/residential-hero"
PATH_SOURCE = (HERO / "walkthrough-path.ts").read_text(encoding="utf-8")
PLAYER_SOURCE = (HERO / "cinematic-walkthrough.tsx").read_text(encoding="utf-8")
MARKS = ast.literal_eval(PATH_SOURCE.split("export const cameraMarks = ")[1].split(" as const")[0])
CHAPTERS = ast.literal_eval(PATH_SOURCE.split("export const chapters = ")[1].split(" as const")[0])
ARRIVAL = {key: float(value) for key, value in re.findall(
    r"(lower|upper|boarding|departure|landing|exit): ([\d.]+)", PATH_SOURCE)}
FPS = 24
LAST = 1297


def spline(progress):
    index = next((i for i, row in enumerate(MARKS[1:]) if row[0] > progress), len(MARKS) - 2)
    a, b = MARKS[index:index + 2]
    span = b[0] - a[0]
    t = (progress - a[0]) / span

    def slope(i, axis):
        if i in (0, len(MARKS) - 1):
            return 0
        left, center, right = MARKS[i - 1:i + 2]
        before, after = center[0] - left[0], right[0] - center[0]
        incoming = (center[axis] - left[axis]) / before
        outgoing = (right[axis] - center[axis]) / after
        if incoming * outgoing <= 0:
            return 0
        return (3 * (before + after) /
                ((before + 2 * after) / incoming + (2 * before + after) / outgoing))

    return [
        (2*t**3 - 3*t**2 + 1)*a[j] + (t**3 - 2*t**2 + t)*span*slope(index, j)
        + (-2*t**3 + 3*t**2)*b[j] + (t**3 - t**2)*span*slope(index + 1, j)
        for j in range(1, 6)
    ]


def ease(start, end, progress):
    t = min(1, max(0, (progress - start) / (end - start)))
    return t**3 * (10 - 15*t + 6*t*t)


def frame_at(progress):
    return 1 + round((LAST - 1) * progress)


def box(collection, name, location, size, material=None):
    # Centered unit box with dimensions applied in the mesh.
    x, y, z = (value / 2 for value in size)
    vertices = [(-x,-y,-z), (x,-y,-z), (x,y,-z), (-x,y,-z),
                (-x,-y,z), (x,-y,z), (x,y,z), (-x,y,z)]
    faces = [(3,2,1,0), (4,5,6,7), (0,1,5,4), (1,2,6,5), (2,3,7,6), (3,0,4,7)]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    collection.objects.link(obj)
    obj.location = location
    if material:
        mesh.materials.append(material)
    return obj


def openings(scene, kind):
    raw = PLAYER_SOURCE.split(f"const {kind}Openings = ")[1].split(";")[0]
    # The browser and the Blender source reserve exactly the same volumes.
    objects = tuple(o for o in scene.objects if o.type == "MESH" and not o.hide_render)
    cutters = bpy.data.collections.new(f"Walkthrough | {kind} apertures")
    scene.collection.children.link(cutters)
    for number, values in enumerate(ast.literal_eval(raw), 1):
        lo, hi = values[:3], values[3:]
        cutter = box(cutters, f"Walkthrough aperture {number}",
                     [(a + b) / 2 for a, b in zip(lo, hi)],
                     [b - a for a, b in zip(lo, hi)])
        cutter.display_type = "WIRE"
        cutter.hide_render = True
        cutter.hide_set(True)
        for obj in objects:
            corners = [obj.matrix_world @ Vector(v) for v in obj.bound_box]
            if not all(min(v[j] for v in corners) < hi[j] and max(v[j] for v in corners) > lo[j]
                       for j in range(3)):
                continue
            modifier = obj.modifiers.new(f"Walkthrough aperture {number}", "BOOLEAN")
            modifier.operation = "DIFFERENCE"
            modifier.solver = "EXACT"
            modifier.object = cutter


def finish(name, color, roughness, metal=0, emission=0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    node = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    node.inputs["Base Color"].default_value = (*color, 1)
    node.inputs["Roughness"].default_value = roughness
    node.inputs["Metallic"].default_value = metal
    node.inputs["Emission Color"].default_value = (*color, 1)
    node.inputs["Emission Strength"].default_value = emission
    return mat


def build_lift(collection):
    timber = finish("Walkthrough | Smoked walnut", (.125, .062, .029), .57)
    brass = finish("Walkthrough | Brushed bronze", (.33, .21, .10), .39, .64)
    stone = finish("Walkthrough | Honed limestone", (.44, .38, .29), .45)
    dark = finish("Walkthrough | Ceiling liner", (.03, .025, .022), .7)
    diffuser = finish("Walkthrough | Opal diffuser", (1, .82, .65), .32, emission=1.7)
    cabin = bpy.data.objects.new("Walkthrough | Lift travel", None)
    collection.objects.link(cabin)

    def panel(label, x, y, z, w, d, h, material):
        obj = box(collection, label, (x, y, z), (w, d, h), material)
        obj.parent = cabin
        return obj

    panel("Car floor", -.02, 2.23, -.034, 1.98, 1.58, .068, stone)
    panel("Car ceiling", -.02, 2.23, 2.48, 1.98, 1.58, .09, dark)
    panel("Walnut west lining", -.97, 2.23, 1.23, .07, 1.58, 2.5, timber)
    panel("Walnut rear lining", -.02, 3, 1.23, 1.98, .058, 2.5, timber)
    panel("Car light diffuser", -.05, 2.24, 2.426, .67, .65, .019, diffuser)
    panel("West handrail", -.91, 2.23, .87, .042, 1.2, .04, brass)
    panel("Rear handrail", -.02, 2.95, .87, 1.62, .038, .04, brass)
    for x in [-.76, .73]:
        panel("Entrance jamb", x, 1.48, 1.22, .47, .075, 2.44, brass)
    for y in [1.59, 2.89]:
        panel("Exit jamb", .94, y, 1.22, .076, .26, 2.44, brass)
    panel("Entrance head", -.02, 1.48, 2.32, 1.12, .08, .24, brass)
    panel("Exit head", .94, 2.23, 2.32, .08, 1.12, .24, brass)
    front = [panel("Entrance leaf", s*.258, 1.5, 1.1, .518, .045, 2.21, brass) for s in (-1, 1)]
    side = [panel("Exit leaf", .938, 2.24+s*.26, 1.1, .047, .524, 2.21, brass) for s in (-1, 1)]
    data = bpy.data.lights.new("Walkthrough | Diffused lift ceiling", "AREA")
    data.energy = 34
    data.shape = "DISK"
    data.size = .65
    data.color = (1, .84, .72)
    lamp = bpy.data.objects.new(data.name, data)
    collection.objects.link(lamp)
    lamp.parent = cabin
    lamp.location = (0, 2.24, 2.4)
    return cabin, front, side


def share_neighborhood(exterior, interior):
    context = bpy.data.collections.new("Walkthrough | Neighborhood beyond the glazing")
    interior.collection.children.link(context)
    for obj in exterior.objects:
        if obj.type != "MESH" or obj.hide_render:
            continue
        corners = [obj.matrix_world @ Vector(v) for v in obj.bound_box]
        lo = [min(v[j] for v in corners) for j in range(3)]
        hi = [max(v[j] for v in corners) for j in range(3)]
        if hi[0] < -12 or lo[0] > 12 or hi[1] < -11.4 or lo[1] > 9 or hi[2] < .31:
            context.objects.link(obj)

def build():
    exterior = bpy.data.scenes["BENZ | Golden hour exterior"]
    interior = bpy.data.scenes["BENZ | Apartment daylight"]
    shaft = bpy.data.scenes.new("BENZ | Enclosed lift")
    shaft.render.engine = "CYCLES"
    shaft.view_settings.view_transform = exterior.view_settings.view_transform
    shaft.cycles.samples = 48
    shaft.cycles.use_denoising = True
    shaft.world = bpy.data.worlds.new("Walkthrough | Enclosed lift")
    shaft.world.color = (.035, .035, .035)

    for scene, kind in [(exterior, "exterior"), (interior, "interior")]:
        bpy.context.window.scene = scene
        openings(scene, kind)

    share_neighborhood(exterior, interior)
    shared = bpy.data.collections.new("BENZ | Animated walkthrough")
    cabin, front, side = build_lift(shared)
    data = bpy.data.cameras.new("BENZ | Fixed walkthrough lens")
    data.sensor_fit = "VERTICAL"
    data.angle_y = math.radians(47)
    data.clip_start = .075
    data.clip_end = 240
    camera = bpy.data.objects.new("BENZ | Cinematic walkthrough camera", data)
    shared.objects.link(camera)
    camera.rotation_mode = "XYZ"

    for scene in (exterior, shaft, interior):
        scene.collection.children.link(shared)
        scene.camera = camera
        scene.render.fps = FPS
        scene.render.resolution_x = 1920
        scene.render.resolution_y = 1080
        scene.render.resolution_percentage = 100
        scene.frame_start, scene.frame_end = 1, LAST

    for frame in range(1, LAST + 1):
        p = (frame - 1) / (LAST - 1)
        x, y, z, yaw, pitch = spline(p)
        camera.location = (x, y, z)
        camera.rotation_euler = (math.radians(90 + pitch), 0, math.radians(-yaw))
        camera.keyframe_insert("location", frame=frame)
        camera.keyframe_insert("rotation_euler", frame=frame)
        if p >= ARRIVAL["boarding"]-.02 and p <= ARRIVAL["exit"]+.025:
            cabin.location.z = max(ARRIVAL["lower"], z-1.6)
            cabin.keyframe_insert("location", frame=frame)
            entry = 1-ease(ARRIVAL["boarding"], ARRIVAL["departure"], p)
            exit = ease(ARRIVAL["landing"], ARRIVAL["exit"], p)
            for i, sign in enumerate((-1, 1)):
                front[i].location.x = sign*(.258+.53*entry)
                front[i].keyframe_insert("location", frame=frame)
                side[i].location.y = 2.24+sign*(.26+.54*exit)
                side[i].keyframe_insert("location", frame=frame)

    cut_a, cut_b = frame_at(ARRIVAL["departure"]), frame_at(ARRIVAL["landing"])
    exterior.frame_start, exterior.frame_end = 1, cut_a - 1
    shaft.frame_start, shaft.frame_end = cut_a, cut_b - 1
    interior.frame_start, interior.frame_end = cut_b, LAST
    master = bpy.data.scenes.new("BENZ | Cinematic walkthrough edit")
    master.render.fps = FPS
    master.render.resolution_x, master.render.resolution_y = 1920, 1080
    master.frame_start, master.frame_end = 1, LAST
    sequence = master.sequence_editor_create()
    for scene, label in [(exterior, "Arrival"), (shaft, "Enclosed lift"), (interior, "Residence")]:
        sequence.strips.new_scene(label, scene, 1, scene.frame_start)
    for p, name in CHAPTERS:
        master.timeline_markers.new(name, frame=frame_at(p))
    for scene in (exterior, shaft, interior, master):
        scene.frame_set(scene.frame_start)
    bpy.context.window.scene = exterior
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "assets/benz-residence-cinematic-walkthrough.blend"))


if __name__ == "__main__":
    build()
