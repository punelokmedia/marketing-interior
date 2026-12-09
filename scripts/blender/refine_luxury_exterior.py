"""Refine the existing Benz exterior and render review views in Cycles.

Run on the Golden hour exterior scene in benz-residence-cinematic-lighting.blend.
Arguments after --: width (1200 default), samples (64 default), optional view names.
"""

import bpy
import math
import random
import sys
from pathlib import Path
from mathutils import Vector


ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "assets" / "luxury-exterior"
SCENE_NAME = "BENZ | Golden hour exterior"
scene = bpy.context.scene
if scene.name != SCENE_NAME:
    raise RuntimeError(f"Select {SCENE_NAME} before running this script.")
if bpy.data.filepath.endswith("benz-residence-luxury-exterior.blend"):
    raise RuntimeError("Rebuild from the cinematic-lighting source project.")
OUTPUT.mkdir(parents=True, exist_ok=True)
args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
width = int(args[0]) if args else 1200
samples = int(args[1]) if len(args) > 1 else 64
selected_views = set(args[2:])
scene.unit_settings.system = "METRIC"
scene.unit_settings.scale_length = 1
scene.frame_set(1)

details = bpy.data.collections.new("Luxury exterior | facade and arrival details")
scene.collection.children.link(details)
randomizer = random.Random(1407)


def principled(material):
    return next(node for node in material.node_tree.nodes if node.type == "BSDF_PRINCIPLED")


def finish(source, name):
    material = bpy.data.materials[source].copy()
    material.name = f"Luxury | {name}"
    return material


def surface(name, color, roughness, metallic=0):
    material = bpy.data.materials.new(f"Luxury | {name}")
    material.use_nodes = True
    shader = principled(material)
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metallic
    return material


stone = finish("Facade | vein-cut warm limestone", "honed limestone")
concrete = finish("Facade | honed mineral podium", "mineral concrete")
oak = finish("Facade | quarter-sawn oak", "quarter-sawn oak")
bronze = finish("Facade | dark champagne bronze", "satin champagne bronze")
glazing = finish("Facade | low-iron facade glazing", "low-iron architectural glazing")
guard_glass = finish("Facade | laminated clear balustrade", "laminated balustrade")
gasket = surface("recessed EPDM glazing gasket", (0.017, 0.015, 0.013), 0.66)
joint = surface("warm stone joints", (0.20, 0.16, 0.12), 0.83)

for material, roughness, transmission in ((glazing, 0.078, 1), (guard_glass, 0.047, 1)):
    shader = principled(material)
    shader.inputs["Base Color"].default_value = (0.95, 0.982, 0.967, 1)
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["IOR"].default_value = 1.50
    shader.inputs["Transmission Weight"].default_value = transmission


def add_microfinish(material, frequency, relief):
    tree = material.node_tree
    shader = principled(material)
    coordinates = tree.nodes.new("ShaderNodeTexCoord")
    noise = tree.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = frequency
    noise.inputs["Detail"].default_value = 2.5
    tree.links.new(coordinates.outputs["Object"], noise.inputs["Vector"])
    bump = tree.nodes.new("ShaderNodeBump")
    bump.label = "Cycles microfinish | retain original baked normal for glTF"
    bump.inputs["Distance"].default_value = relief
    bump.inputs["Strength"].default_value = 0.19
    tree.links.new(noise.outputs["Fac"], bump.inputs["Height"])
    normal = shader.inputs["Normal"]
    if normal.is_linked:
        tree.links.new(normal.links[0].from_socket, bump.inputs["Normal"])
    tree.links.new(bump.outputs["Normal"], normal)


for material, frequency, relief in ((stone, 90, 0.0015), (concrete, 125, 0.0019),
                                    (oak, 105, 0.0007), (bronze, 220, 0.00018)):
    add_microfinish(material, frequency, relief)

replacements = {name: material for name, material in (
    ("Facade | vein-cut warm limestone", stone), ("Facade | honed mineral podium", concrete),
    ("Facade | quarter-sawn oak", oak), ("Facade | dark champagne bronze", bronze),
    ("Facade | low-iron facade glazing", glazing), ("Facade | laminated clear balustrade", guard_glass),
)}
facade = next(c for c in scene.collection.children if c.name.startswith("Residence exterior study"))
visible = [obj for obj in facade.all_objects if obj.type == "MESH" and obj.visible_get() and not obj.hide_render]
for obj in visible:
    for slot in obj.material_slots:
        if slot.material and slot.material.name in replacements:
            material = replacements[slot.material.name]
            slot.link = "OBJECT"
            slot.material = material


def box(name, location, size, material, radius=0.0, rotation=None):
    """Create dimensions in metres, with per-face UVs scaled to the finish."""
    x, y, z = (length / 2 for length in size)
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(
        [(-x, -y, -z), (x, -y, -z), (x, y, -z), (-x, y, -z),
         (-x, -y, z), (x, -y, z), (x, y, z), (-x, y, z)], [],
        [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4),
         (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)],
    )
    mesh.update()
    uv = mesh.uv_layers.new()
    for face in mesh.polygons:
        axis = max(range(3), key=lambda index: abs(face.normal[index]))
        u, v = [index for index in range(3) if index != axis]
        for index in face.loop_indices:
            point = mesh.vertices[mesh.loops[index].vertex_index].co
            uv.data[index].uv = (point[u] * 0.7, point[v] * 0.7)
    obj = bpy.data.objects.new(name, mesh)
    details.objects.link(obj)
    obj.location = location
    if rotation:
        obj.rotation_mode = "QUATERNION"
        obj.rotation_quaternion = rotation
    mesh.materials.append(material)
    if radius:
        bevel = obj.modifiers.new("Machined edge radius", "BEVEL")
        bevel.width = radius
        bevel.segments = 2
    return obj


# Keep the existing curved terraces, pane spacing and structural grid.
for obj in visible:
    if not obj.name.startswith("Laminated glass guard"):
        continue
    center = obj.matrix_world.translation.copy()
    dimensions = list(obj.dimensions)
    thin_axis = min(range(2), key=lambda axis: dimensions[axis])
    dimensions[thin_axis] = 0.043
    dimensions[1 - thin_axis] += 0.012
    center.z += dimensions[2] / 2 + 0.006
    dimensions[2] = 0.026
    if center.z > 27:
        continue
    box("Balcony | satin cap over laminated guard", center, dimensions, bronze, 0.003,
        obj.matrix_world.to_quaternion())

for obj in visible:
    if not obj.name.startswith("Insulated low-iron glass unit"):
        continue
    center = obj.matrix_world.translation.copy()
    if center.y > -4.9:
        continue
    dims = obj.dimensions
    if not 0.5 < dims.x < 2.5 or dims.y > 0.08:
        continue
    for side in (-1, 1):
        box("Window | recessed sill and head seals",
            (center.x, center.y - dims.y * 0.48, center.z + side * (dims.z / 2 - 0.005)),
            (dims.x, 0.022, 0.014), gasket)

# A 1.9 m clear double-leaf vestibule behind the existing canopy structure.
for x in (-2.01, -1.0, 1.0, 2.01):
    box("Lobby | thermally broken bronze jamb", (x, -6.23, 1.52), (0.054, 0.12, 2.31), bronze, 0.003)
for z in (0.39, 2.67):
    box("Lobby | recessed bronze threshold and head", (0, -6.23, z), (4.07, 0.13, 0.048), bronze, 0.003)
for x in (-1.505, 1.505):
    box("Lobby | fixed low-iron sidelight", (x, -6.23, 1.52), (0.96, 0.024, 2.24), glazing)
for x in (-0.5, 0.5):
    box("Lobby | framed swing door glass", (x, -6.23, 1.52), (0.937, 0.024, 2.19), glazing)
    for offset in (-0.477, 0.477):
        box("Lobby | bronze door stile", (x + offset, -6.23, 1.52), (0.029, 0.053, 2.24), bronze, 0.003)
    for z in (0.417, 2.623):
        box("Lobby | bronze door rails", (x, -6.23, z), (0.97, 0.053, 0.042), bronze, 0.003)
    pull_x = math.copysign(0.13, x)
    box("Lobby | solid bronze pull", (pull_x, -6.329, 1.19), (0.028, 0.024, 0.66), bronze, 0.006)
    for z in (0.92, 1.46):
        box("Lobby | pull stand-off", (pull_x, -6.28, z), (0.022, 0.077, 0.024), bronze, 0.004)

box("Lobby | honed stone reception fascia", (2.36, -4.69, 0.89), (1.63, 0.59, 0.93), stone, 0.024)
box("Lobby | oak reception worktop", (2.36, -4.69, 1.38), (1.68, 0.67, 0.058), oak, 0.009)
box("Lobby | recessed shadow plinth", (2.36, -4.69, 0.44), (1.49, 0.46, 0.15), bronze, 0.008)

# Fine stone joints at the canopy landing, outside the clear door path.
for x in (-3.19, -2.16, -0.91, 0.44, 1.56, 2.76, 3.72):
    box("Arrival | honed paving movement joints", (x, -9.69, 0.407), (0.008, 1.63, 0.002), joint)
for y in (-10.46, -9.62, -8.91):
    box("Arrival | aligned transverse stone joint", (0, y, 0.407), (8.51, 0.008, 0.002), joint)

# Existing CC0 vegetation stays instanced. Break up the identical foreground silhouettes.
for obj in sorted(scene.objects, key=lambda item: item.name):
    if not obj.instance_collection or not obj.name.startswith("island tree"):
        continue
    position = obj.matrix_world.translation
    if not (abs(position.x) < 43 and -23 < position.y < 24):
        continue
    obj.rotation_euler.z += randomizer.uniform(-1.3, 1.3)
    scale = randomizer.uniform(0.89, 1.14)
    obj.scale *= scale

for light in scene.objects:
    if light.type == "LIGHT" and light.name == "Lobby ceiling glow":
        light.data.energy = 195
    if light.type == "LIGHT" and light.data.type == "SUN":
        light.data.angle = math.radians(0.65)
        print("Daylight", light.name, light.data.energy, flush=True)


def make_camera(name, location, target, lens, vertical_shift=0):
    data = bpy.data.cameras.new(name)
    camera = bpy.data.objects.new(name, data)
    details.objects.link(camera)
    camera.location = location
    camera.rotation_euler = (Vector(target) - camera.location).to_track_quat("-Z", "Y").to_euler()
    data.lens = lens
    data.shift_y = vertical_shift
    data.clip_end = 600
    return camera


hero = scene.camera
arrival = make_camera("Luxury review | Arrival", (3.7, -14.7, 1.74), (0.0, -6.1, 1.74), 30, 0.027)
detail = make_camera("Luxury review | Terrace and glazing", (16.6, -19.4, 12.5), (3.5, -5.8, 12.5), 51)
views = {"boulevard": hero, "arrival": arrival, "terrace": detail}
if not selected_views <= views.keys():
    raise ValueError(f"Unknown review views: {selected_views - views.keys()}")

scene.render.engine = "CYCLES"
scene.cycles.samples = samples
scene.cycles.use_adaptive_sampling = True
scene.cycles.adaptive_threshold = 0.02
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 12
scene.cycles.diffuse_bounces = 6
scene.cycles.glossy_bounces = 6
scene.cycles.transmission_bounces = 10
scene.render.use_persistent_data = True
scene.render.resolution_x = width
scene.render.resolution_y = round(width * 2 / 3)
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGB"
scene.render.image_settings.color_depth = "8"

bpy.ops.wm.save_as_mainfile(filepath=str(OUTPUT / "benz-residence-luxury-exterior.blend"),
                           compress=True)
for name, camera in views.items():
    if not selected_views or name in selected_views:
        scene.camera = camera
        scene.render.filepath = str(OUTPUT / f"{name}.png")
        bpy.ops.render.render(write_still=True)
