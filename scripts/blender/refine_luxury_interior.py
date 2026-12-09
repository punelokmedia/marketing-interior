"""Refine the authored penthouse, save a separate Blender revision, and render its rooms."""

import math
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "assets" / "luxury-interior"
SOURCE_SCENE = "BENZ | Apartment daylight"
scene = bpy.context.scene
if scene.name != SOURCE_SCENE or bpy.data.filepath.endswith("benz-residence-luxury-interior.blend"):
    raise RuntimeError("Start in the Apartment daylight scene of the exterior or cinematic-lighting master.")

OUTPUT.mkdir(parents=True, exist_ok=True)
args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
width = int(args[0]) if args else 1000
samples = int(args[1]) if len(args) > 1 else 32
selection = set(args[2:])
scene.frame_set(1)
details = bpy.data.collections.new("Luxury interior | finish details, styling and review")
scene.collection.children.link(details)
apartment = next(c for c in scene.collection.children if c.name.startswith("BENZ | Penthouse apartment"))


def shader(material):
    return next(node for node in material.node_tree.nodes if node.type == "BSDF_PRINCIPLED")


def copy_material(source, name):
    material = bpy.data.materials[source].copy()
    material.name = f"Penthouse | {name}"
    return material


def finish(name, color, roughness, metallic=0, emission=0):
    material = bpy.data.materials.new(f"Penthouse | {name}")
    if not material.node_tree:
        material.use_nodes = True
    pbr = shader(material)
    pbr.inputs["Base Color"].default_value = (*color, 1)
    pbr.inputs["Roughness"].default_value = roughness
    pbr.inputs["Metallic"].default_value = metallic
    if emission:
        pbr.inputs["Emission Color"].default_value = (*color, 1)
        pbr.inputs["Emission Strength"].default_value = emission
    return material


def stone_texture():
    # A material-space slab with meandering mineral seams, fine branches and
    # cloudy calcite. Use a packed image so Cycles and glTF share the pattern.
    size = 1024
    rng = np.random.default_rng(880)
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / size

    def noise(frequency):
        lattice = rng.random((frequency + 1, frequency + 1), dtype=np.float32)
        gx, gy = x * frequency, y * frequency
        ix, iy = gx.astype(np.int32), gy.astype(np.int32)
        dx, dy = gx - ix, gy - iy
        dx, dy = dx * dx * (3 - 2 * dx), dy * dy * (3 - 2 * dy)
        return ((1 - dy) * ((1 - dx) * lattice[iy, ix] + dx * lattice[iy, ix + 1])
                + dy * ((1 - dx) * lattice[iy + 1, ix] + dx * lattice[iy + 1, ix + 1]))

    broad, fine, grain = noise(4), noise(19), noise(98)
    direction = 2.25 * x + 0.77 * y + (broad - 0.5) * 0.86 + (fine - 0.5) * 0.12
    primary = np.exp(-np.abs(np.sin(math.pi * direction)) * 22)
    branching = np.exp(-np.abs(np.sin(math.pi * (direction * 2.48 + 0.14 * fine))) * 58)
    cloud = np.exp(-np.abs(np.sin(math.pi * direction)) * 3.7)
    veins = primary * (0.24 + 0.18 * fine) + branching * 0.065 + cloud * 0.055
    rgba = np.ones((size, size, 4), dtype=np.float32)
    pale = (0.929, 0.905, 0.857)
    for index, component in enumerate(pale):
        rgba[..., index] = np.clip(component + (broad - 0.5) * 0.094
                                  + (grain - 0.5) * 0.022 - veins * (1.0 + index * 0.08), 0, 1)
    image = bpy.data.images.new("Ivory marble | calcite and taupe veining", size, size, alpha=False)
    image.colorspace_settings.name = "sRGB"
    image.pixels.foreach_set(rgba.ravel())
    image.filepath_raw = str(OUTPUT / "ivory-marble-albedo.png")
    image.file_format = "PNG"
    image.save()
    image.pack()
    return image


def tune_wood_map(material, socket_name, filename, transform):
    socket = shader(material).inputs[socket_name]
    node = socket.links[0].from_node if socket.is_linked else None
    if not node or node.type != "TEX_IMAGE" or not node.image:
        return
    source = node.image
    width, height = source.size
    rgba = np.empty(width * height * 4, dtype=np.float32)
    source.pixels.foreach_get(rgba)
    rgb = rgba.reshape(-1, 4)[:, :3]
    rgb[:] = np.clip(transform(rgb), 0, 1)
    image = bpy.data.images.new(filename, width, height, alpha=False)
    image.colorspace_settings.name = source.colorspace_settings.name
    image.pixels.foreach_set(rgba)
    image.filepath_raw = str(OUTPUT / (filename + ".png"))
    image.file_format = "PNG"
    image.save()
    image.pack()
    node.image = image


def neutral_walnut(rgb):
    luminance = rgb @ np.array([0.22, 0.71, 0.07])
    natural = luminance[:, None] * np.array([1.12, 0.99, 0.86])
    return 0.48 * rgb + 0.52 * natural + 0.043 * (1 - rgb)


walnut = copy_material("Natural walnut", "open-pore walnut joinery")
tune_wood_map(walnut, "Base Color", "walnut-at-consistent-white-balance", neutral_walnut)
tune_wood_map(walnut, "Roughness", "walnut-open-pore-roughness", lambda rgb: 0.34 + 0.22 * rgb)
travertine = copy_material("Facade | vein-cut warm limestone", "honed vein-cut travertine")
linen = copy_material("Oatmeal | interlaced natural linen", "oatmeal textured linen")
ivory = copy_material("Living | warm ivory woven upholstery", "ivory woven upholstery")
wool = copy_material("Living | sculpted oat wool rug", "handwoven dune wool")
brass = copy_material("Facade | dark champagne bronze", "brushed satin brass")
marble = finish("honed ivory marble", (0.82, 0.79, 0.74), 0.28)
opal = finish("warm opal diffuser", (1, 0.79, 0.54), 0.29, emission=3)
ceramic = finish("satin ivory stoneware", (0.69, 0.62, 0.51), 0.33)
umber = finish("smoked umber stoneware", (0.135, 0.085, 0.053), 0.39)
plaster = copy_material("Warm mineral plaster", "warm lime plaster")

marble_image = marble.node_tree.nodes.new("ShaderNodeTexImage")
marble_image.image = stone_texture()
marble.node_tree.links.new(marble_image.outputs["Color"], shader(marble).inputs["Base Color"])

brass_node = shader(brass)
base = brass_node.inputs["Base Color"]
for link in list(base.links):
    brass.node_tree.links.remove(link)
base.default_value = (0.63, 0.415, 0.19, 1)
anisotropy = next((socket for socket in brass_node.inputs
                   if socket.name.startswith("Anisotrop") and "Rotation" not in socket.name), None)
if anisotropy:
    anisotropy.default_value = 0.35
roughness = brass_node.inputs["Roughness"]
if roughness.is_linked:
    remap = brass.node_tree.nodes.new("ShaderNodeMapRange")
    remap.inputs["To Min"].default_value = 0.26
    remap.inputs["To Max"].default_value = 0.49
    brass.node_tree.links.new(roughness.links[0].from_socket, remap.inputs["Value"])
    brass.node_tree.links.new(remap.outputs["Result"], roughness)


def change_slot(slot, material):
    slot.link = "OBJECT"
    slot.material = material


for obj in apartment.all_objects:
    if obj.type not in {"MESH", "CURVE"}:
        continue
    name = obj.name.lower()
    for slot in obj.material_slots:
        if not slot.material:
            continue
        original = slot.material.name
        if original == "White quartz" or name.startswith(("island limestone worktop",
                                                            "bookmatched island waterfall return")):
            change_slot(slot, marble)
        elif original in {"Natural walnut", "Original walnut grain", "Original walnut grain.001"}:
            change_slot(slot, walnut)
        elif (original in {"Facade | quarter-sawn oak", "White oak", "Original oak grain",
                           "Original oak grain.001"} and "skirting" not in name):
            change_slot(slot, walnut)
        elif original in {"Facade | dark champagne bronze", "Brushed nickel", "Satin champagne bronze"}:
            change_slot(slot, brass)
        elif original == "Facade | vein-cut warm limestone":
            change_slot(slot, travertine)
        elif original in {"Original teal upholstery", "Original sage upholstery", "Original linen upholstery"}:
            change_slot(slot, linen)
        elif original == "Original cream upholstery":
            change_slot(slot, ivory)


def panel(name, center, dimensions, material, bevel):
    x, y, z = (length / 2 for length in dimensions)
    points = [(-x, -y, -z), (x, -y, -z), (x, y, -z), (-x, y, -z),
              (-x, -y, z), (x, -y, z), (x, y, z), (-x, y, z)]
    faces = [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4),
             (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(points, [], faces)
    mesh.update()
    uv = mesh.uv_layers.new()
    for face in mesh.polygons:
        axis = max(range(3), key=lambda index: abs(face.normal[index]))
        u, v = [index for index in range(3) if index != axis]
        for corner in face.loop_indices:
            co = mesh.vertices[mesh.loops[corner].vertex_index].co
            uv.data[corner].uv = (co[u] + 0.5, co[v] + 0.5)
    obj = bpy.data.objects.new(name, mesh)
    details.objects.link(obj)
    obj.location = center
    mesh.materials.append(material)
    if bevel:
        modifier = obj.modifiers.new("Soft finished edge", "BEVEL")
        modifier.width = bevel
        modifier.segments = 3
        modifier.harden_normals = True
    return obj


def lay_rug(name, center, size, corner_radius):
    # Rounded outline in plan rather than a bevel clipped by a thin rug height.
    x, y = (value / 2 for value in size)
    points = []
    for cx, cy, start in ((x, y, 0), (-x, y, 90), (-x, -y, 180), (x, -y, 270)):
        cx -= math.copysign(corner_radius, cx)
        cy -= math.copysign(corner_radius, cy)
        for index in range(9):
            angle = math.radians(start + index * 90 / 8)
            points.append((cx + corner_radius * math.cos(angle), cy + corner_radius * math.sin(angle), 0))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(points, [], [list(range(len(points)))])
    mesh.update()
    uv = mesh.uv_layers.new()
    for index, loop in enumerate(mesh.loops):
        u, v, _ = points[loop.vertex_index]
        uv.data[index].uv = (u / size[0] + 0.5, v / size[1] + 0.5)
    obj = bpy.data.objects.new(name, mesh)
    details.objects.link(obj)
    obj.location = center
    mesh.materials.append(wool)
    obj.modifiers.new("Woven pile depth", "SOLIDIFY").thickness = 0.009


def dining_drape():
    columns, rows = 72, 22
    points = []
    for row in range(rows + 1):
        v = row / rows
        for column in range(columns + 1):
            u = column / columns
            fold = math.cos(math.tau * (6.8 * u + 0.26 * u * u + 0.12 * math.sin(v * 4)))
            x = 10.33 + (0.037 + 0.008 * (1 - v)) * fold
            y = 1.22 + 0.86 * u + 0.023 * (1 - v) * math.sin(math.tau * u)
            z = 29.105 + 2.62 * v + 0.008 * (1 - v) * fold
            points.append((x, y, z))
    width = columns + 1
    faces = [(r * width + c, r * width + c + 1, (r + 1) * width + c + 1, (r + 1) * width + c)
             for r in range(rows) for c in range(columns)]
    mesh = bpy.data.meshes.new("Dining | lined linen drapery")
    mesh.from_pydata(points, [], faces)
    mesh.update()
    uv = mesh.uv_layers.new()
    for index, loop in enumerate(mesh.loops):
        row, column = divmod(loop.vertex_index, width)
        uv.data[index].uv = (column / columns, row / rows)
    mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    mesh.materials.append(bpy.data.materials["Living | lined oatmeal linen"])
    obj = bpy.data.objects.new(mesh.name, mesh)
    details.objects.link(obj)
    obj.modifiers.new("Lined fabric thickness", "SOLIDIFY").thickness = 0.0013


def ceramic_form(name, center, radii_height, material):
    profile = list(radii_height)
    rings = 64
    vertices = [(radius * math.cos(a * math.tau / rings), radius * math.sin(a * math.tau / rings), height)
                for radius, height in profile for a in range(rings)]
    faces = [(row * rings + i, row * rings + (i + 1) % rings,
              (row + 1) * rings + (i + 1) % rings, (row + 1) * rings + i)
             for row in range(len(profile) - 1) for i in range(rings)]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    mesh.materials.append(material)
    mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    obj = bpy.data.objects.new(name, mesh)
    details.objects.link(obj)
    obj.location = center


def area(name, location, target, energy, size, width_y, color):
    light = bpy.data.lights.new(name, "AREA")
    light.energy = energy
    light.shape = "RECTANGLE"
    light.size = size
    light.size_y = width_y
    light.color = color
    obj = bpy.data.objects.new(name, light)
    details.objects.link(obj)
    obj.location = location
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat("-Z", "Y").to_euler()


warm = (1.0, 0.84, 0.69)
neutral = (1.0, 0.94, 0.85)

# Living and dining already have fitted coves, an upholstered seating group,
# and built-in storage. Bring their art, stone, metal and lighting into the scheme.
area("Living | concealed media wall wash", (4.08, -2.52, 31.67), (4.08, -2.16, 30.52), 8, 2.1, 0.14, warm)
ceramic_form("Dining | hand-thrown low stoneware bowl", (8.63, 0.22, 29.86),
             [(0.001, 0), (0.087, 0), (0.105, 0.018), (0.158, 0.071),
              (0.155, 0.075), (0.146, 0.068), (0.095, 0.021), (0.001, 0.014)], umber)
ceramic_form("Dining | small closed-neck ivory vessel", (8.53, 0.50, 29.86),
             [(0.001, 0), (0.055, 0), (0.077, 0.034), (0.080, 0.109), (0.066, 0.154),
              (0.031, 0.185), (0.025, 0.221), (0.020, 0.220), (0.022, 0.175), (0.001, 0.016)], ceramic)

# Integrated task light and a muted stoneware group in the kitchen.
panel("Kitchen | recessed opal task channel", (2.11, 0.27, 30.824), (0.026, 1.48, 0.012), opal, 0.002)
area("Kitchen | under-cabinet task light", (2.12, 0.28, 30.806), (2.26, 0.28, 30.01), 24, 0.12, 1.49, warm)
area("Kitchen | broad daylight reflected from east glazing", (8.70, 0.32, 31.34),
     (2.36, 0.05, 30.02), 110, 1.9, 1.15, (0.91, 0.95, 1.0))
panel("Kitchen | rounded walnut preparation board", (4.35, -0.59, 30.018), (0.34, 0.24, 0.027), walnut, 0.012)
ceramic_form("Kitchen | turned ceramic bottle", (4.42, -0.59, 30.033),
             [(0.001, 0), (0.034, 0), (0.048, 0.012), (0.048, 0.13), (0.021, 0.165),
              (0.019, 0.207), (0.014, 0.207), (0.014, 0.165), (0.001, 0.015)], ceramic)

# The existing mattress measures 1.52 × 2.03 m. Retain the model and its sewn
# bedding and add a wool rug, wall padding and a recessed evening wash.
lay_rug("Master | rounded woven wool underlay", (8.60, 5.09, 29.074), (2.56, 2.72), 0.10)
for x in (7.93, 8.27, 8.61, 8.95, 9.29):
    panel("Master | individually upholstered headwall infill", (x, 6.265, 30.11),
          (0.325, 0.047, 0.96), linen, 0.020)
area("Master | concealed warm headwall graze", (8.62, 6.20, 31.49), (8.62, 6.44, 30.72),
     21, 1.82, 0.07, warm)
ceramic_form("Master | bedside stoneware vessel", (7.24, 6.13, 29.716),
             [(0.001, 0), (0.048, 0), (0.061, 0.017), (0.061, 0.095), (0.046, 0.14),
              (0.023, 0.167), (0.019, 0.168), (0.020, 0.145), (0.001, 0.01)], ceramic)

# Match the kitchen's stone at the vanity and keep the honed travertine
# in the wet area. A pair of opal sconces motivates the soft mirror lighting.
for x in (3.53, 4.61):
    panel("Bath | brushed brass sconce backplate", (x, 6.493, 30.72), (0.078, 0.03, 0.46), brass, 0.012)
    panel("Bath | framed opal sconce diffuser", (x, 6.462, 30.72), (0.043, 0.049, 0.408), opal, 0.019)
    area("Bath | soft vanity sconce", (x, 6.425, 30.72), (x, 5.35, 30.60), 18, 0.09, 0.43, warm)
area("Bath | reflected ceiling fill", (3.24, 5.10, 31.55), (3.24, 5.10, 30.01), 30, 0.63, 0.86, neutral)

# Keep the galleries clear. Add a low-profile relief panel and light it
# from the existing ceiling zone without placing furniture in the route.
panel("Gallery | recessed walnut relief frame", (6.024, 5.12, 30.48), (0.027, 0.61, 0.77), walnut, 0.007)
panel("Gallery | textured lime relief ground", (6.002, 5.12, 30.48), (0.019, 0.555, 0.72), plaster, 0.008)
for y, z, span in ((4.98, 30.54, 0.22), (5.09, 30.43, 0.32), (5.20, 30.49, 0.26), (5.29, 30.55, 0.15)):
    panel("Gallery | moulded relief detail", (5.985, y, z), (0.019, 0.065, span), plaster, 0.009)
area("Gallery | plaster wall-wash slot", (5.72, 5.10, 31.60), (6.02, 5.12, 30.50), 23, 0.16, 0.72, warm)
panel("Gallery | end wall honed travertine inset", (5.47, 6.481, 30.45), (0.99, 0.037, 2.66), travertine, 0.007)
area("Gallery | wash across travertine end wall", (5.46, 6.17, 31.58), (5.46, 6.47, 30.33),
     18, 0.66, 0.09, warm)
area("Entry | concealed cross light", (3.34, 2.72, 31.58), (3.15, 2.34, 30.03), 23, 0.75, 0.24, neutral)
panel("Entry | walnut frame at plaster return", (3.38, 3.126, 30.71), (0.89, 0.026, 0.59), walnut, 0.008)
panel("Entry | neutral plaster surface in frame", (3.38, 3.107, 30.71), (0.82, 0.018, 0.52), plaster, 0.005)
for x, z in ((3.14, 30.72), (3.29, 30.65), (3.45, 30.78), (3.60, 30.74)):
    panel("Entry | hand-finished ceramic relief", (x, 3.084, z), (0.14, 0.03, 0.27), ceramic, 0.014)

# Continue the original lift portal through the opening so the kitchen's
# sightline ends inside the building instead of looking into the world.
portal = bpy.data.collections.get("Penthouse lift landing and core portal | Golden hour exterior")
if portal and portal not in scene.collection.children[:]:
    scene.collection.children.link(portal)
for y in (1.54, 2.78):
    panel("Entry | lime-plastered vestibule return", (0.42, y, 30.47), (2.70, 0.10, 2.82), plaster, 0.002)
panel("Entry | finished lift recess back wall", (-0.97, 2.16, 30.46), (0.12, 1.30, 2.80), plaster, 0.003)
for y in (1.88, 2.44):
    panel("Entry | brushed brass recessed lift leaf", (-0.895, y, 30.17), (0.037, 0.55, 2.20), brass, 0.002)
panel("Entry | off-black elevator head reveal", (-0.869, 2.16, 31.29), (0.033, 1.15, 0.045), umber, 0.002)
area("Entry | soft lift vestibule bounce", (0.43, 2.16, 31.49), (-0.7, 2.16, 30.29), 19, 0.61, 0.39, warm)

panel("Dining | recessed walnut artwork frame", (8.83, 2.215, 30.77), (1.31, 0.034, 0.72), walnut, 0.009)
panel("Dining | mineral relief artwork ground", (8.83, 2.192, 30.77), (1.248, 0.025, 0.66), plaster, 0.006)
for x, z, height in ((8.42, 30.74, 0.24), (8.60, 30.79, 0.36), (8.78, 30.84, 0.42),
                     (8.96, 30.84, 0.34), (9.14, 30.78, 0.19)):
    panel("Dining | hand-formed ceramic relief", (x, 2.169, z), (0.13, 0.035, height), ceramic, 0.016)
area("Dining | soft artwork wall wash", (8.83, 1.87, 31.64), (8.83, 2.24, 30.73), 17, 0.95, 0.12, warm)
dining_drape()

# The outdoor bistro's upholstered seat and hardwood frames received the
# same neutral palette above. A formed stoneware cup finishes the table.
ceramic_form("Balcony | slim outdoor stoneware cup", (3.27, -7.52, 29.864),
             [(0.001, 0), (0.031, 0), (0.042, 0.012), (0.043, 0.083),
              (0.040, 0.086), (0.036, 0.081), (0.030, 0.016), (0.001, 0.014)], umber)


def camera(name, position, target, lens, shift=0):
    data = bpy.data.cameras.new(name)
    obj = bpy.data.objects.new(name, data)
    details.objects.link(obj)
    obj.location = position
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat("-Z", "Y").to_euler()
    data.lens = lens
    data.shift_y = shift
    data.clip_start = 0.045
    return obj


cameras = {
    "living": bpy.data.objects["Daylight | Ivory sofa and filtered glazing"],
    "dining": camera("Review | Dining", (6.24, -1.67, 30.53), (8.66, 0.27, 30.41), 30),
    "kitchen": camera("Review | Kitchen", (6.30, 1.68, 30.52), (2.96, -0.04, 30.34), 25),
    "master": bpy.data.objects["Daylight | Master suite"],
    "bathroom": camera("Review | Bathroom", (4.70, 3.99, 30.53), (3.59, 5.86, 30.37), 21),
    "balcony": camera("Review | Balcony", (6.56, -7.86, 30.47), (3.12, -7.40, 30.14), 25),
    "entry-gallery": camera("Review | Entry gallery", (2.02, 2.18, 30.49), (4.70, 2.73, 30.45), 22),
    "private-gallery": camera("Review | Private gallery", (5.46, 3.02, 30.49), (5.55, 5.91, 30.36), 21),
}
if not selection <= cameras.keys():
    raise ValueError(f"Unknown review views: {selection - cameras.keys()}")

scene.unit_settings.system = "METRIC"
scene.unit_settings.scale_length = 1
scene.camera = cameras["living"]
scene.render.engine = "CYCLES"
scene.cycles.samples = samples
scene.cycles.use_denoising = True
scene.cycles.use_adaptive_sampling = True
scene.cycles.adaptive_threshold = 0.045
scene.cycles.max_bounces = 9
scene.cycles.diffuse_bounces = 5
scene.cycles.glossy_bounces = 5
scene.cycles.transmission_bounces = 7
scene.cycles.caustics_reflective = False
scene.cycles.caustics_refractive = False
scene.render.use_persistent_data = True
scene.render.resolution_x = width
scene.render.resolution_y = round(width * 2 / 3)
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGB"
scene.render.image_settings.color_depth = "8"
scene["interior_review_views"] = ", ".join(cameras)
bpy.ops.wm.save_as_mainfile(filepath=str(OUTPUT / "benz-residence-luxury-interior.blend"), compress=True)

for room, review in cameras.items():
    if not selection or room in selection:
        scene.camera = review
        scene.render.filepath = str(OUTPUT / f"{room}.png")
        print(f"CYCLES review: {room}", flush=True)
        bpy.ops.render.render(write_still=True)
