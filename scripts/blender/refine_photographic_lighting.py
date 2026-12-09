"""Build the photographic lighting master, render its views, and bake static receivers.

    blender -b assets/luxury-interior/benz-residence-luxury-interior.blend --python-exit-code 1 --python scripts/blender/refine_photographic_lighting.py -- setup
    blender -b assets/photographic-lighting/benz-residence-photographic.blend --python-exit-code 1 --python scripts/blender/refine_photographic_lighting.py -- render exterior|interior|cutaway
    blender -b assets/photographic-lighting/benz-residence-photographic.blend --python-exit-code 1 --python scripts/blender/refine_photographic_lighting.py -- bake exterior|interior
"""

import json
import math
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "assets" / "photographic-lighting"
OUTPUT.mkdir(parents=True, exist_ok=True)
args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
mode = args[0] if args else "setup"
scenes = {
    "exterior": "BENZ | Golden hour exterior",
    "interior": "BENZ | Apartment daylight",
    "cutaway": "BENZ | Penthouse architectural cutaway",
}
views = {
    "exterior": {
        "boulevard": "Golden 01 | Boulevard arrival",
        "arrival": "Luxury review | Arrival",
        "terrace": "Luxury review | Terrace and glazing",
    },
    "interior": {
        "living": "Daylight | Ivory sofa and filtered glazing",
        "dining": "Review | Dining",
        "kitchen": "Review | Kitchen",
        "master": "Daylight | Master suite",
        "bathroom": "Review | Bathroom",
        "balcony": "Review | Balcony",
        "entry-gallery": "Review | Entry gallery",
        "private-gallery": "Review | Private gallery",
    },
}
exposures = {"exterior": 0.10, "interior": 0.27, "cutaway": 0.35}
# Blender xy rectangle, bake height, lower and upper limits of visible receivers.
receivers = {
    "exterior": ((-4.38, -11.37, 4.38, -8.74), 0.415, (0.29, 0.419), (256, 96)),
    "interior": ((1.87, -8.43, 10.47, 6.49), 29.092, (29.049, 29.105), (288, 496)),
}


def configure(scene, samples, threshold):
    scene.render.engine = "CYCLES"
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = threshold
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 12
    scene.cycles.diffuse_bounces = 6
    scene.cycles.glossy_bounces = 6
    scene.cycles.transmission_bounces = 10
    scene.cycles.transparent_max_bounces = 12
    scene.cycles.caustics_reflective = False
    scene.cycles.caustics_refractive = False
    scene.render.use_persistent_data = True
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "None"
    scene.view_settings.gamma = 1


def background(scene):
    return next((n for n in scene.world.node_tree.nodes if n.type == "BACKGROUND"), None)


def correct_sky_hemisphere(scene):
    tree = scene.world.node_tree
    environment_node = next((node for node in tree.nodes if node.type == "TEX_ENVIRONMENT"), None)
    if not environment_node or not environment_node.inputs["Vector"].is_linked:
        return
    rotation = environment_node.inputs["Vector"].links[0].from_node
    if rotation.type != "VECTOR_ROTATE" or not rotation.inputs["Vector"].is_linked:
        return
    source = rotation.inputs["Vector"].links[0].from_socket
    if source.node.type != "TEX_COORD" or source.name != "Normal":
        return
    # Cycles world Normal points back toward the ray source. Preserve the
    # authored azimuth and restore the sky to the upper hemisphere.
    hemisphere = tree.nodes.new("ShaderNodeVectorMath")
    hemisphere.operation = "MULTIPLY"
    hemisphere.label = "Correct HDR sky hemisphere"
    hemisphere.inputs[1].default_value = (1, 1, -1)
    tree.links.new(source, hemisphere.inputs[0])
    tree.links.new(hemisphere.outputs["Vector"], rotation.inputs["Vector"])


def tune_area(scene, name, energy, size_y=None):
    obj = scene.objects.get(name)
    if obj and obj.type == "LIGHT" and obj.data.type == "AREA":
        obj.data = obj.data.copy()
        obj.data.energy = energy
        if size_y is not None:
            obj.data.size_y = size_y


def set_roughness(material_name, value):
    material = bpy.data.materials.get(material_name)
    if material:
        pbr = next((n for n in material.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if pbr and not pbr.inputs["Roughness"].is_linked:
            pbr.inputs["Roughness"].default_value = value


def prepare_cutaway(scene):
    if not scene.get("benz_photo_complete_plan"):
        scene.camera.data = scene.camera.data.copy()
        scene.camera.data.ortho_scale *= 1.59
        scene["benz_photo_complete_plan"] = True
    finishes = {
        "Original sage upholstery": "Penthouse | oatmeal textured linen",
        "Original teal upholstery": "Penthouse | oatmeal textured linen",
        "Natural walnut": "Penthouse | open-pore walnut joinery",
        "Original walnut grain": "Penthouse | open-pore walnut joinery",
        "Facade | dark champagne bronze": "Penthouse | brushed satin brass",
    }
    for obj in scene.objects:
        if obj.type != "MESH":
            continue
        for slot in obj.material_slots:
            if not slot.material:
                continue
            finish = finishes.get(slot.material.name)
            if obj.name.startswith(("Island limestone worktop", "Bookmatched island waterfall return")):
                finish = "Penthouse | honed ivory marble"
            replacement = bpy.data.materials.get(finish) if finish else None
            if replacement:
                slot.link = "OBJECT"
                slot.material = replacement


def setup():
    if bpy.data.filepath.endswith("benz-residence-photographic.blend"):
        raise RuntimeError("Use the reviewed luxury-interior master as the setup source.")
    for scene in bpy.data.scenes:
        if scene.name == "Scene" or not scene.camera:
            continue
        configure(scene, 64, 0.02)
    for key, name in scenes.items():
        scene = bpy.data.scenes[name]
        scene.view_settings.exposure = exposures[key]
        scene.world = scene.world.copy()
        correct_sky_hemisphere(scene)
    exterior, interior, cutaway = (bpy.data.scenes[scenes[name]] for name in ("exterior", "interior", "cutaway"))
    # The sunset HDR already contains a direct-light lobe. Preserve that single
    # source in Cycles, with soft reflected fill in the covered entrance.
    background(exterior).inputs["Strength"].default_value = 0.76
    tune_area(exterior, "Lobby ceiling glow", 142, 0.58)
    # Scale the supplementary window sources against the overcast environment.
    strength = background(interior).inputs["Strength"]
    strength.default_value *= 1.13
    for name, energy, width in (
        ("South living | sky reflected off terrace", 470, 1.3),
        ("East living | sky through sheers", 212, 1.6),
        ("East dining | sky through glazing", 155, 1.6),
        ("East master | sky through glazing", 300, 1.6),
        ("Master | concealed warm headwall graze", 14, 0.16),
        ("Bath | reflected ceiling fill", 24, 0.92),
        ("Gallery | wash across travertine end wall", 13, 0.14),
        ("Dining | soft artwork wall wash", 12, 0.18),
    ):
        tune_area(interior, name, energy, width)
    sun = interior.objects.get("Soft morning sun")
    if sun:
        sun.data = sun.data.copy()
        sun.data.energy = 0.52
        sun.data.angle = math.radians(0.58)
    set_roughness("Luxury | low-iron architectural glazing", 0.101)
    set_roughness("Luxury | laminated balustrade", 0.061)
    set_roughness("Facade | low-iron facade glazing", 0.106)
    set_roughness("Apartment | silver mirror", 0.024)
    set_roughness("Penthouse | honed ivory marble", 0.34)
    other = bpy.data.scenes.get("BENZ | Living room interior photography")
    if other:
        other.view_settings.exposure = exposures["interior"]
    cutaway.view_settings.exposure = exposures["cutaway"]
    prepare_cutaway(cutaway)
    # The edited bedroom, bathroom, and galleries live in the daylight master.
    # The cutaway retains its separate orthographic scene and purpose-built rig.
    bpy.context.window.scene = interior
    bpy.ops.wm.save_as_mainfile(filepath=str(OUTPUT / "benz-residence-photographic.blend"), compress=True)


def render(key, options):
    scene = bpy.data.scenes[scenes[key]]
    bpy.context.window.scene = scene
    scene.frame_set(1)
    camera_set = views.get(key, {"apartment": scene.camera.name})
    selected = set(options)
    quick = "--review" in selected
    selected.discard("--review")
    if not selected <= camera_set.keys():
        raise ValueError(f"Unknown views: {selected - camera_set.keys()}")
    samples = 18 if quick else (40 if key == "exterior" else 32)
    configure(scene, samples, 0.055 if quick else 0.035)
    scene.render.resolution_x = 720 if quick else (900 if key == "exterior" else 840)
    scene.render.resolution_y = scene.render.resolution_x * 2 // 3
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    folder = OUTPUT / key
    folder.mkdir(exist_ok=True)
    for name, camera in camera_set.items():
        if selected and name not in selected:
            continue
        scene.camera = scene.objects[camera]
        scene.render.filepath = str(folder / f"{name}.png")
        print(f"PHOTO reference {key}/{name}", flush=True)
        bpy.ops.render.render(write_still=True)


def render_web(groups):
    """Render offsets within the three authored homepage shots."""
    steps = {
        "exterior": ("boulevard", (0.3, 0.6, 1.0), 1),
        "cutaway": (None, (0.34, 0.67, 1.0), 5),
        "interior": ("living", (0.0, 0.33, 0.67), 8),
    }
    if not set(groups) <= steps.keys() | {"poster"}:
        raise ValueError("Use exterior, cutaway, interior or poster as homepage shot names.")
    folder = OUTPUT / "homepage"
    folder.mkdir(exist_ok=True)
    if not groups or "poster" in groups:
        scene = bpy.data.scenes[scenes["exterior"]]
        bpy.context.window.scene = scene
        scene.frame_set(1)
        scene.camera = scene.objects[views["exterior"]["boulevard"]]
        configure(scene, 24, 0.045)
        scene.render.resolution_x = 1200
        scene.render.resolution_y = 800
        scene.render.resolution_percentage = 100
        scene.render.image_settings.file_format = "PNG"
        scene.render.image_settings.color_mode = "RGB"
        scene.render.filepath = str(folder / "00.png")
        print("PHOTO homepage poster/00", flush=True)
        bpy.ops.render.render(write_still=True)
    for key, (view, fractions, start) in steps.items():
        if groups and key not in groups:
            continue
        scene = bpy.data.scenes[scenes[key]]
        bpy.context.window.scene = scene
        scene.frame_set(1)
        original = scene.objects[views[key][view]] if view else scene.camera
        camera = original.copy()
        camera.data = original.data.copy()
        scene.collection.objects.link(camera)
        scene.camera = camera
        configure(scene, 16, 0.055)
        scene.render.resolution_x = 720
        scene.render.resolution_y = 480
        scene.render.resolution_percentage = 100
        scene.render.image_settings.file_format = "PNG"
        scene.render.image_settings.color_mode = "RGB"
        for index, fraction in enumerate(fractions, start):
            camera.location = original.location
            if key == "exterior":
                camera.location += Vector((-3, 4, 1.35)) * fraction
                camera.rotation_euler = (Vector((0, -0.5, 16)) - camera.location).to_track_quat("-Z", "Y").to_euler()
            elif key == "cutaway":
                camera.location += Vector((0.17, -0.11, 0.04)) * fraction
                camera.data.ortho_scale = original.data.ortho_scale * (1 - 0.034 * fraction)
            else:
                camera.location += Vector((-0.23, -0.10, 0)) * (1 - fraction)
            scene.render.filepath = str(folder / f"{index:02}.png")
            print(f"PHOTO homepage {key}/{index:02}", flush=True)
            bpy.ops.render.render(write_still=True)
        if key == "interior":
            camera.location = (7.45, -3.15, 30.15)
            camera.rotation_euler = (Vector((3.96, -4.25, 29.60)) - camera.location).to_track_quat("-Z", "Y").to_euler()
            camera.data.lens = 42
            camera.data.shift_y = 0
            scene.render.filepath = str(folder / "finishes.png")
            print("PHOTO homepage interior/finishes", flush=True)
            bpy.ops.render.render(write_still=True)


def save_hdr(image, pixels, filename):
    height, width, _ = pixels.shape
    target = bpy.data.images.new(filename.name, width, height, alpha=False, float_buffer=True)
    target.colorspace_settings.name = image.colorspace_settings.name
    target.pixels.foreach_set(np.ascontiguousarray(pixels, dtype=np.float32).ravel())
    target.filepath_raw = str(filename)
    target.file_format = "HDR"
    target.save()
    bpy.data.images.remove(target)


def y_up(vector):
    return [float(vector[0]), float(vector[2]), float(-vector[1])]


def environment(scene, key, folder):
    world_nodes = scene.world.node_tree.nodes
    texture = next(node for node in world_nodes if node.type == "TEX_ENVIRONMENT" and node.image)
    rotation = next((node for node in world_nodes if node.type == "VECTOR_ROTATE"), None)
    angle = rotation.inputs["Angle"].default_value if rotation else 0
    if rotation and rotation.invert:
        angle = -angle
    corrected = any(node.label == "Correct HDR sky hemisphere" for node in world_nodes)
    azimuth_offset = math.pi if corrected else 0
    strength = background(scene).inputs["Strength"].default_value
    sw, sh = texture.image.size
    original = np.empty(sw * sh * 4, dtype=np.float32)
    texture.image.pixels.foreach_get(original)
    original = original.reshape(sh, sw, 4)
    ambient = original.copy()
    if key == "exterior":
        # Separate the localized sun from diffuse HDR illumination so the
        # browser shadow-casting key carries the same source only once.
        luma = original[..., :3] @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
        row, column = np.unravel_index(np.argmax(luma), luma.shape)
        lon = ((column + 0.5) / sw - 0.5) * math.tau
        lat = ((row + 0.5) / sh - 0.5) * math.pi
        rows = np.arange(sh)[:, None]
        cols = np.arange(sw)[None, :]
        rays_lat = ((rows + 0.5) / sh - 0.5) * math.pi
        rays_lon = ((cols + 0.5) / sw - 0.5) * math.tau
        cos_between = np.sin(rays_lat) * math.sin(lat) + np.cos(rays_lat) * math.cos(lat) * np.cos(rays_lon - lon)
        cap = max(float(np.percentile(luma, 99.8)) * 1.8, float(luma[row, column]) * 0.007)
        scale = np.where(cos_between >= math.cos(0.052), np.minimum(1, cap / np.maximum(luma, 1e-6)), 1)
        ambient[..., :3] *= scale[..., None]
        solid_angle = np.cos(rays_lat) * (math.tau / sw) * (math.pi / sh)
        rgb = ((original[..., :3] - ambient[..., :3]) * solid_angle[..., None]).sum(axis=(0, 1)) * strength
        # Three.js uses the same equirectangular longitude after Blender Z-up
        # is converted to Y-up. The world node applies the inverse yaw.
        yaw = lon + angle + azimuth_offset
        direction = [math.cos(lat) * math.cos(yaw), math.sin(lat), math.cos(lat) * math.sin(yaw)]
    else:
        sun = scene.objects["Soft morning sun"]
        direction = y_up(sun.matrix_world.to_quaternion() @ Vector((0, 0, 1)))
        rgb = np.asarray(sun.data.color) * sun.data.energy
    factor = max(1, sw // 1024)
    pixels = ambient.reshape(sh // factor, factor, sw // factor, factor, 4).mean(axis=(1, 3))
    save_hdr(texture.image, pixels, folder / "environment.hdr")
    peak = max(float(rgb.max()), 0.001)
    return {"environmentIntensity": strength, "environmentYaw": azimuth_offset - angle,
            "exposureEv": exposures[key], "sunDirection": direction,
            "sunColor": (rgb / peak).tolist(), "sunIntensity": peak}


def bake(key):
    scene = bpy.data.scenes[scenes[key]]
    bpy.context.window.scene = scene
    scene.frame_set(1)
    configure(scene, 24, 0.055)
    scene.render.use_persistent_data = False
    scene.cycles.use_denoising = False
    folder = OUTPUT / (key + "-bake")
    folder.mkdir(exist_ok=True)
    rectangle, height, limits, resolution = receivers[key]
    ao_only = "--ao-only" in args[2:]
    bounce_only = "--bounce-only" in args[2:]
    metadata = (json.loads((folder / "lighting.json").read_text(encoding="utf-8"))
                if ao_only else environment(scene, key, folder))
    metadata.update({"rectangle": rectangle, "heightRange": limits})
    print(f"BAKE source {key}: {metadata}", flush=True)
    x0, y0, x1, y1 = rectangle
    mesh = bpy.data.meshes.new(f"Static receiver atlas | {key}")
    mesh.from_pydata([(x0, y0, height), (x1, y0, height), (x1, y1, height), (x0, y1, height)],
                    [], [(0, 1, 2, 3)])
    mesh.update()
    uv = mesh.uv_layers.new()
    for corner, corners in enumerate(((0, 0), (1, 0), (1, 1), (0, 1))):
        uv.data[corner].uv = corners
    receiver = bpy.data.objects.new(mesh.name, mesh)
    scene.collection.objects.link(receiver)
    receiver.visible_shadow = False
    receiver.visible_glossy = False
    material = bpy.data.materials.new(mesh.name)
    if not material.node_tree:
        material.use_nodes = True
    mesh.materials.append(material)
    tree = material.node_tree
    output = next(node for node in tree.nodes if node.type == "OUTPUT_MATERIAL")
    diffuse = tree.nodes.new("ShaderNodeBsdfDiffuse")
    diffuse.inputs["Color"].default_value = (1, 1, 1, 1)
    tree.links.new(diffuse.outputs[0], output.inputs["Surface"])
    image_node = tree.nodes.new("ShaderNodeTexImage")
    tree.nodes.active = image_node
    bpy.ops.object.select_all(action="DESELECT")
    receiver.select_set(True)
    bpy.context.view_layer.objects.active = receiver
    settings = scene.render.bake
    settings.use_selected_to_active = False
    settings.use_clear = True
    settings.margin = 3
    settings.use_pass_direct = False
    settings.use_pass_indirect = True
    settings.use_pass_color = False

    maps = [("EMIT", "occlusion.png")]
    if not ao_only:
        maps.insert(0, ("DIFFUSE", "bounce.exr"))
    if bounce_only:
        maps = maps[:1]
    for kind, filename in maps:
        if kind == "EMIT":
            ao = tree.nodes.new("ShaderNodeAmbientOcclusion")
            ao.inputs["Distance"].default_value = 0.65 if key == "interior" else 0.9
            ao.samples = 24
            emission = tree.nodes.new("ShaderNodeEmission")
            tree.links.new(ao.outputs["AO"], emission.inputs["Color"])
            tree.links.new(emission.outputs[0], output.inputs["Surface"])
        image = bpy.data.images.new(filename, *resolution, float_buffer=(kind == "DIFFUSE"), alpha=False)
        image.colorspace_settings.name = "Linear Rec.709" if kind == "DIFFUSE" else "Non-Color"
        image_node.image = image
        print(f"BAKE {key} {kind}", flush=True)
        bpy.ops.object.bake(type=kind)
        image.file_format = "OPEN_EXR" if kind == "DIFFUSE" else "PNG"
        image.filepath_raw = str(folder / filename)
        image.save()
        image_node.image = None
        bpy.data.images.remove(image)
    (folder / "lighting.json").write_text(json.dumps(metadata, indent=2), encoding="utf-8")


if mode == "setup":
    setup()
elif mode == "render":
    render(args[1], args[2:])
elif mode == "render-all":
    for name in scenes:
        render(name, args[1:])
elif mode == "render-web":
    render_web(args[1:])
elif mode == "bake":
    bake(args[1])
else:
    raise ValueError(f"Unknown lighting mode: {mode}")
