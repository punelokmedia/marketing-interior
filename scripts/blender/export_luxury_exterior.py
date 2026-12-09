"""Export the reviewed exterior as a standalone, metre-scale browser GLB."""

import bpy
import json
import numpy as np
import sys
from collections import Counter, defaultdict
from pathlib import Path
from mathutils import Vector


ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "assets" / "luxury-exterior"
args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
source = bpy.context.scene
if not source.collection.children.get("Luxury exterior | facade and arrival details"):
    raise RuntimeError("Open the refined exterior Blender file and select the Golden hour exterior scene.")

source.frame_set(1)
depsgraph = bpy.context.evaluated_depsgraph_get()

# Keep texture-backed normal maps in glTF. Keep the extra procedural microfinish
# in the saved Cycles project, which this exporter never writes.
for material in bpy.data.materials:
    if not material.name.startswith("Luxury |") or not material.node_tree:
        continue
    tree = material.node_tree
    shader = next(node for node in tree.nodes if node.type == "BSDF_PRINCIPLED")
    for node in list(tree.nodes):
        if node.type == "BUMP" and node.label.startswith("Cycles microfinish"):
            if node.inputs["Normal"].is_linked:
                tree.links.new(node.inputs["Normal"].links[0].from_socket, shader.inputs["Normal"])
            tree.nodes.remove(node)


def three(vector):
    return [round(float(vector[0]), 5), round(float(vector[2]), 5), round(float(-vector[1]), 5)]


cameras = {}
for camera in source.objects:
    if camera.type != "CAMERA" or (camera != source.camera and not camera.name.startswith("Luxury review")):
        continue
    world = camera.matrix_world
    rotation = world.to_quaternion()
    cameras[camera.name] = {
        "position": three(world.translation),
        "target": three(world.translation + rotation @ Vector((0, 0, -10))),
        "horizontalFovDegrees": round(camera.data.angle_x * 180 / 3.1415926536, 3),
        "verticalSensorShift": camera.data.shift_y,
    }

daylight = {}
for obj in source.objects:
    if obj.type == "LIGHT" and obj.data.type == "SUN" and not obj.hide_render:
        daylight[obj.name] = {
            "directionToLight": three(obj.matrix_world.to_quaternion() @ Vector((0, 0, 1))),
            "linearColor": list(obj.data.color),
            "angularDiameterRadians": obj.data.angle,
        }

path = OUTPUT / "benz-residence-exterior-source.glb"
world_nodes = source.world.node_tree.nodes
sky = next(node for node in world_nodes if node.type == "TEX_ENVIRONMENT" and node.image)
background = next(node for node in world_nodes if node.type == "BACKGROUND")
rotation = next((node for node in world_nodes if node.type == "VECTOR_ROTATE"), None)
image = sky.image
source_width, source_height = image.size
factor = max(1, source_width // 1024)
if source_width % factor or source_height % factor or not image.is_float:
    raise RuntimeError(f"Expected a divisible, floating-point HDR environment, found {image.name}.")
width, height = source_width // factor, source_height // factor
pixels = np.empty(source_width * source_height * 4, dtype=np.float32)
image.pixels.foreach_get(pixels)
pixels = pixels.reshape(height, factor, width, factor, 4).mean(axis=(1, 3))
environment_path = OUTPUT / "benz-residence-environment.hdr"
environment = bpy.data.images.new("Benz exterior | browser HDR", width, height,
                                  alpha=False, float_buffer=True)
environment.colorspace_settings.name = image.colorspace_settings.name
environment.pixels.foreach_set(pixels.ravel())
environment.filepath_raw = str(environment_path)
environment.file_format = "HDR"
environment.save()
bpy.data.images.remove(environment)
metadata = {
    "asset": "benz-residence-exterior-web.glb",
    "units": "metres",
    "axes": "glTF Y up",
    "environment": {
        "file": environment_path.name,
        "sourceImage": image.name,
        "width": width,
        "height": height,
        "strength": background.inputs["Strength"].default_value,
        "blenderWorldRotationRadians": rotation.inputs["Angle"].default_value if rotation else 0,
    },
    "recommendedThreeToneMapping": "AgXToneMapping",
    "views": cameras,
    "referenceSun": daylight,
}
(OUTPUT / "browser-integration.json").write_text(json.dumps(metadata, indent=2), encoding="utf-8")
if "--environment-only" in args:
    sys.exit(0)

assets = []
meshes = {}
for item in depsgraph.object_instances:
    obj = item.object
    if not item.show_self or obj.type != "MESH" or obj.hide_render or not obj.data.polygons:
        continue
    parent = item.parent
    if item.is_instance and parent and parent.hide_render:
        continue
    matrix = item.matrix_world.copy()
    position = matrix.translation
    if abs(position.x) > 73 or position.y > 66 or position.y < -53:
        continue
    original = obj.original
    material_names = tuple(slot.material.name if slot.material else "" for slot in obj.material_slots)
    # Reuse actual linked asset meshes. Evaluated procedural geometry and
    # modifiers are flattened only where they contribute to the silhouette.
    evaluate = original.type != "MESH" or bool(original.modifiers)
    key = (original.name if evaluate else original.data.name, material_names)
    if key not in meshes:
        if evaluate:
            mesh = bpy.data.meshes.new_from_object(obj, preserve_all_data_layers=True, depsgraph=depsgraph)
        else:
            mesh = original.data.copy()
        for index, slot in enumerate(obj.material_slots):
            if index < len(mesh.materials) and mesh.materials[index] != slot.material:
                mesh.materials[index] = slot.material
        meshes[key] = mesh
    assets.append((original.name, matrix, key))
print(f"Prepared {len(assets):,} placements from {len(meshes):,} unique evaluated meshes.", flush=True)

export_scene = bpy.data.scenes.new("Benz exterior | browser delivery")
bpy.context.window.scene = export_scene
counts = Counter(key for _, _, key in assets)
batches = defaultdict(list)
instance_groups = {}
for name, matrix, key in assets:
    mesh = meshes[key]
    position = matrix.translation
    cell = (int(position.x // 22), int(position.y // 22), int(position.z // 14))
    if counts[key] == 1 and len(mesh.vertices) <= 3500 and not mesh.color_attributes and matrix.determinant() > 0:
        uvs = tuple(layer.name for layer in mesh.uv_layers)
        batches[cell, key[1], uvs].append((name, matrix, mesh))
        continue
    obj = bpy.data.objects.new(name, mesh)
    export_scene.collection.objects.link(obj)
    if counts[key] > 1:
        if cell not in instance_groups:
            group = bpy.data.objects.new(f"Linked exterior assets {cell}", None)
            export_scene.collection.objects.link(group)
            instance_groups[cell] = group
        obj.parent = instance_groups[cell]
    obj.matrix_world = matrix

def batch_mesh(name, items, uv_names):
    """Concatenate small static parts while preserving their corner normals and UVs."""
    vertices, corners, starts, counts, normals, smooth, material_slots = ([] for _ in range(7))
    uv_data = {name: [] for name in uv_names}
    vertex_offset = corner_offset = 0
    for _, matrix, source in items:
        transform = np.asarray(matrix, dtype=np.float32)
        points = np.empty((len(source.vertices), 3), dtype=np.float32)
        source.vertices.foreach_get("co", points.ravel())
        vertices.append(points @ transform[:3, :3].T + transform[:3, 3])
        indices = np.empty(len(source.loops), dtype=np.int32)
        source.loops.foreach_get("vertex_index", indices)
        corners.append(indices + vertex_offset)
        loop_start = np.empty(len(source.polygons), dtype=np.int32)
        source.polygons.foreach_get("loop_start", loop_start)
        starts.append(loop_start + corner_offset)
        loop_total = np.empty(len(source.polygons), dtype=np.int32)
        source.polygons.foreach_get("loop_total", loop_total)
        counts.append(loop_total)
        face_smooth = np.empty(len(source.polygons), dtype=np.bool_)
        source.polygons.foreach_get("use_smooth", face_smooth)
        smooth.append(face_smooth)
        slots = np.empty(len(source.polygons), dtype=np.int32)
        source.polygons.foreach_get("material_index", slots)
        material_slots.append(slots)
        corner_normals = np.empty((len(source.loops), 3), dtype=np.float32)
        source.corner_normals.foreach_get("vector", corner_normals.ravel())
        corner_normals = corner_normals @ np.linalg.inv(transform[:3, :3])
        lengths = np.linalg.norm(corner_normals, axis=1, keepdims=True)
        normals.append(corner_normals / np.maximum(lengths, 1e-12))
        for uv_name in uv_names:
            values = np.empty(len(source.loops) * 2, dtype=np.float32)
            source.uv_layers[uv_name].uv.foreach_get("vector", values)
            uv_data[uv_name].append(values)
        vertex_offset += len(source.vertices)
        corner_offset += len(source.loops)

    mesh = bpy.data.meshes.new(name)
    for material in items[0][2].materials:
        mesh.materials.append(material)
    mesh.vertices.add(vertex_offset)
    mesh.loops.add(corner_offset)
    mesh.polygons.add(sum(len(array) for array in starts))
    mesh.vertices.foreach_set("co", np.concatenate(vertices).ravel())
    mesh.loops.foreach_set("vertex_index", np.concatenate(corners))
    mesh.polygons.foreach_set("loop_start", np.concatenate(starts))
    mesh.polygons.foreach_set("loop_total", np.concatenate(counts))
    mesh.polygons.foreach_set("material_index", np.concatenate(material_slots))
    mesh.polygons.foreach_set("use_smooth", np.concatenate(smooth))
    for uv_name, arrays in uv_data.items():
        mesh.uv_layers.new(name=uv_name).uv.foreach_set("vector", np.concatenate(arrays))
    mesh.update(calc_edges=True)
    mesh.normals_split_custom_set(np.concatenate(normals).tolist())
    return mesh


for (cell, materials, uv_names), items in batches.items():
    if len(items) == 1:
        name, matrix, mesh = items[0]
        obj = bpy.data.objects.new(name, mesh)
        export_scene.collection.objects.link(obj)
        obj.matrix_world = matrix
        continue
    name = f"Exterior {cell} | {' + '.join(materials)}"
    mesh = batch_mesh(name, items, uv_names)
    obj = bpy.data.objects.new(name, mesh)
    export_scene.collection.objects.link(obj)
print(f"Exporting {len(export_scene.objects):,} batched nodes.", flush=True)

bpy.ops.export_scene.gltf(
    filepath=str(path),
    export_format="GLB",
    use_active_scene=True,
    export_image_format="WEBP",
    export_image_quality=82,
    export_meshopt_compression_enable=True,
    export_meshopt_extension="EXT_meshopt_compression",
    export_gpu_instances=True,
    export_animations=False,
    export_cameras=False,
    export_lights=False,
)
print(f"Browser delivery: {path.stat().st_size:,} bytes", flush=True)
