"""Export the reviewed penthouse at building coordinates as a single web GLB."""

import json
import struct
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "assets" / "luxury-interior"
scene = bpy.context.scene
details = scene.collection.children.get("Luxury interior | finish details, styling and review")
if scene.name != "BENZ | Apartment daylight" or not details:
    raise RuntimeError("Open the reviewed luxury-interior Blender project in the Apartment daylight scene.")

rooms = scene["interior_review_views"].split(", ")
missing = [room for room in rooms if not (OUTPUT / f"{room}.png").is_file()]
if missing:
    raise RuntimeError(f"Render the room reference set before exporting. Missing: {', '.join(missing)}")

apartment = next(c for c in scene.collection.children if c.name.startswith("BENZ | Penthouse apartment"))
eligible = set(apartment.all_objects) | set(details.all_objects)
portal = scene.collection.children.get("Penthouse lift landing and core portal | Golden hour exterior")
if portal:
    eligible.update(portal.all_objects)
eligible.update(obj for obj in scene.objects if obj.type in {"LIGHT", "CAMERA"})
for obj in bpy.context.view_layer.objects:
    obj.select_set(obj in eligible and obj.visible_get() and not obj.hide_render)

raw = OUTPUT / "penthouse-export.partial.glb"
bpy.ops.export_scene.gltf(filepath=str(raw), export_format="GLB", use_active_scene=True,
                           use_selection=True, export_image_format="WEBP", export_image_quality=85,
                           export_meshopt_compression_enable=True, export_gpu_instances=True,
                           export_apply=True, export_cameras=True, export_lights=True,
                           export_animations=False)

# Blender can leave texture entries without a source when material nodes
# cannot be translated to glTF. Restore the material's scalar fallback.
blob = raw.read_bytes()
assert blob[:4] == b"glTF" and len(blob) == struct.unpack_from("<I", blob, 8)[0]
json_length = struct.unpack_from("<I", blob, 12)[0]
document = json.loads(blob[20:20 + json_length])
assert len(document["scenes"]) == 1
texture_map = {}
textures = []
for index, texture in enumerate(document.get("textures", [])):
    extensions = texture.get("extensions", {})
    if "source" in texture or "source" in extensions.get("EXT_texture_webp", {}):
        texture_map[index] = len(textures)
        textures.append(texture)
document["textures"] = textures


def repair_textures(node):
    for key, item in list(node.items()):
        if not isinstance(item, dict):
            continue
        if key.endswith("Texture") and "index" in item:
            if item["index"] in texture_map:
                item["index"] = texture_map[item["index"]]
            else:
                del node[key]
        else:
            repair_textures(item)


for material in document.get("materials", []):
    repair_textures(material)

payload = json.dumps(document, separators=(",", ":")).encode()
payload += b" " * (-len(payload) % 4)
binary_chunk = blob[20 + json_length:]
header = struct.pack("<4sII", b"glTF", 2, 20 + len(payload) + len(binary_chunk))
raw.write_bytes(header + struct.pack("<I4s", len(payload), b"JSON") + payload + binary_chunk)
final = OUTPUT / "benz-residence-interior-web.glb"
raw.replace(final)


def y_up(vector):
    return [round(vector[0], 5), round(vector[2], 5), round(-vector[1], 5)]


# glTF punctual lights cannot carry the window bounce and cove areas used
# by Cycles. Store their positions, directions, size, and power for the host.
area_lights = []
for obj in scene.objects:
    if obj.type != "LIGHT" or obj.hide_render or obj.data.type != "AREA":
        continue
    area_lights.append({
        "name": obj.name,
        "position": y_up(obj.matrix_world.translation),
        "direction": y_up(obj.matrix_world.to_quaternion() @ Vector((0, 0, -1))),
        "watts": obj.data.energy,
        "sizeMetres": [obj.data.size, obj.data.size_y],
        "linearColor": list(obj.data.color),
    })
environment = next((node.image.name for node in scene.world.node_tree.nodes
                    if node.type == "TEX_ENVIRONMENT" and node.image), None)
metadata = {"asset": final.name, "units": "metres", "axes": "Y up", "floorHeight": 29.06,
            "environmentSource": environment, "reviewViews": rooms, "cyclesAreaLights": area_lights}
(OUTPUT / "interior-integration.json").write_text(json.dumps(metadata, indent=2), encoding="utf-8")
print(f"Interior delivery: {final.stat().st_size:,} bytes", flush=True)
