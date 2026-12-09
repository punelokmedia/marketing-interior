import assert from "node:assert/strict";
import { readFile, writeFile, rename } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";

const root = path.resolve(import.meta.dirname, "../../public/residence/photographic-v1");
const extension = "EXT_meshopt_compression";
const types = { 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);

// Source and compact model names; keep in step with residence-assets.ts.
const variants = {
  exterior: ["model-v2.glb", "model-compact-v2.glb"],
  interior: ["model.glb", "model-compact-v1.glb"],
};

async function compactModel(folder) {
  const [sourceName, compactName] = variants[folder];
  const source = await readFile(path.join(root, folder, sourceName));
  const jsonSize = source.readUInt32LE(12);
  const gltf = JSON.parse(source.subarray(20, 20 + jsonSize));
  const binary = source.subarray(28 + jsonSize);
  assert(!gltf.skins && !gltf.animations && gltf.buffers.length === 2);
  const generated = new Map();
  // Compact devices draw every tree at its far LOD, so the near data is not shipped.
  for (const mesh of gltf.meshes) {
    if (mesh.extras?.foliageLod !== "near") continue;
    const far = gltf.meshes.find(candidate => candidate.name === `${mesh.name} far`);
    assert(far, `Missing far LOD for ${mesh.name}`);
    mesh.primitives = structuredClone(far.primitives);
  }

  function data(view, packed = false) {
    const compressed = view.extensions?.[extension];
    if (!compressed) return binary.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
    const start = compressed.byteOffset ?? 0;
    const bytes = binary.subarray(start, start + compressed.byteLength);
    if (packed) return bytes;
    const decoded = new Uint8Array(compressed.count * compressed.byteStride);
    MeshoptDecoder.decodeGltfBuffer(decoded, compressed.count, compressed.byteStride, bytes, compressed.mode, compressed.filter ?? "NONE");
    return decoded;
  }

  function columns(index) {
    const accessor = gltf.accessors[index];
    const view = gltf.bufferViews[accessor.bufferView];
    const Type = types[accessor.componentType];
    const width = accessor.type === "SCALAR" ? 1 : Number(accessor.type.at(-1));
    const stride = Type.BYTES_PER_ELEMENT * width;
    assert(!accessor.sparse && (!view.byteStride || stride === view.byteStride));
    const bytes = data(view);
    const start = bytes.byteOffset + (accessor.byteOffset ?? 0);
    const array = new Type(bytes.buffer.slice(start, start + accessor.count * stride));
    return { accessor, width, array };
  }

  function addAccessor(sourceAccessor, array, width, count, index) {
    const stride = array.BYTES_PER_ELEMENT * width;
    const mode = index ? "TRIANGLES" : "ATTRIBUTES";
    const bytes = new Uint8Array(array.buffer);
    const bitDepth = sourceAccessor.type === "VEC3" ? 20 : 18;
    const filter = !index && array instanceof Float32Array ? "EXPONENTIAL" : "NONE";
    const packed = filter === "EXPONENTIAL" ? MeshoptEncoder.encodeFilterExp(array, count, stride, bitDepth) : bytes;
    const encoded = MeshoptEncoder.encodeGltfBuffer(packed, count, stride, mode);
    const bufferView = gltf.bufferViews.length;
    generated.set(bufferView, encoded);
    gltf.bufferViews.push({
      buffer: 1, byteLength: bytes.length, target: index ? 34963 : 34962,
      extensions: { [extension]: { buffer: 0, byteStride: stride, byteLength: encoded.length, count, mode, filter } },
    });
    const next = { ...sourceAccessor, bufferView, count, byteOffset: 0 };
    if (index) {
      next.componentType = array instanceof Uint16Array ? 5123 : 5125;
      delete next.min;
      delete next.max;
    }
    gltf.accessors.push(next);
    return gltf.accessors.length - 1;
  }

  let highTriangles = 0;
  let compactTriangles = 0;
  for (const mesh of gltf.meshes) {
    for (const primitive of mesh.primitives) {
      assert((primitive.mode ?? 4) === 4 && !primitive.targets);
      const count = gltf.accessors[primitive.indices].count;
      highTriangles += count / 3;
      compactTriangles += count / 3;
      // Tree LODs are already reduced by whole leaves; edge collapse would tear the leaf cards.
      if (count < 360 || mesh.extras?.foliageLod) continue;
      const position = columns(primitive.attributes.POSITION);
      const index = columns(primitive.indices);
      const normals = columns(primitive.attributes.NORMAL).array;
      const material = gltf.materials[primitive.material]?.name ?? "";
      const fine = /glaz|balustrad|rail|glass|jamb|frame|threshold/i.test(material);
      const target = Math.max(48, Math.floor(count / 3 * (fine ? .65 : .29))) * 3;
      const [simplified] = MeshoptSimplifier.simplifyWithAttributes(
        new Uint32Array(index.array), position.array, 3, normals, 3, [.15, .15, .15], null,
        target, fine ? .008 : .02,
      );
      if (simplified.length > count * .87 || !simplified.length) continue;
      const [remap, vertexCount] = MeshoptEncoder.reorderMesh(simplified, true, true);
      const compact = vertexCount <= 65536 ? new Uint16Array(simplified) : simplified;
      primitive.indices = addAccessor(index.accessor, compact, 1, compact.length, true);
      for (const [attribute, oldIndex] of Object.entries(primitive.attributes)) {
        const { accessor, width, array } = attribute === "POSITION" ? position : columns(oldIndex);
        const output = new array.constructor(vertexCount * width);
        for (let old = 0; old < remap.length; old++) {
          if (remap[old] === 0xffffffff) continue;
          output.set(array.subarray(old * width, (old + 1) * width), remap[old] * width);
        }
        primitive.attributes[attribute] = addAccessor(accessor, output, width, vertexCount, false);
      }
      compactTriangles += (simplified.length - count) / 3;
    }
  }

  for (const image of gltf.images) {
    const pipeline = sharp(data(gltf.bufferViews[image.bufferView]));
    const { width, height } = await pipeline.metadata();
    if (Math.max(width, height) <= 512) continue;
    generated.set(image.bufferView, await pipeline.resize(512, 512, { fit: "inside" }).webp({ quality: 83 }).toBuffer());
  }

  const accessorRemap = new Map();
  const accessors = [];
  function retain(old) {
    if (!accessorRemap.has(old)) {
      accessorRemap.set(old, accessors.length);
      accessors.push(gltf.accessors[old]);
    }
    return accessorRemap.get(old);
  }
  function remapAttributes(attributes) {
    for (const key in attributes) attributes[key] = retain(attributes[key]);
  }
  for (const mesh of gltf.meshes) {
    for (const primitive of mesh.primitives) {
      primitive.indices = retain(primitive.indices);
      remapAttributes(primitive.attributes);
    }
  }
  for (const node of gltf.nodes) {
    const instances = node.extensions?.EXT_mesh_gpu_instancing?.attributes;
    if (instances) remapAttributes(instances);
  }
  gltf.accessors = accessors;

  const chunks = [];
  let offset = 0;
  let fallbackOffset = 0;
  const viewRemap = new Map();
  const views = [];
  for (const item of [...accessors, ...gltf.images]) {
    const old = item.bufferView;
    if (!viewRemap.has(old)) {
      const view = gltf.bufferViews[old];
      const bytes = Buffer.from(generated.get(old) ?? data(view, true));
      const compressed = view.extensions?.[extension];
      if (compressed) {
        compressed.byteOffset = offset;
        view.byteOffset = fallbackOffset;
        fallbackOffset += (view.byteLength + 3) & ~3;
      } else {
        view.byteOffset = offset;
        view.byteLength = bytes.length;
      }
      const padding = (4 - bytes.length % 4) % 4;
      chunks.push(bytes, Buffer.alloc(padding));
      offset += bytes.length + padding;
      viewRemap.set(old, views.length);
      views.push(view);
    }
    item.bufferView = viewRemap.get(old);
  }
  gltf.bufferViews = views;
  gltf.buffers[0].byteLength = offset;
  gltf.buffers[1].byteLength = fallbackOffset;

  const text = Buffer.from(JSON.stringify(gltf));
  const json = Buffer.concat([text, Buffer.alloc((4 - text.length % 4) % 4, 0x20)]);
  const header = Buffer.alloc(20);
  header.write("glTF");
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(28 + json.length + offset, 8);
  header.writeUInt32LE(json.length, 12);
  header.write("JSON", 16);
  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(offset);
  binHeader.writeUInt32LE(0x004e4942, 4);
  const output = Buffer.concat([header, json, binHeader, ...chunks]);
  console.log(folder, "compact bytes", output.length, "of", source.length);
  assert(output.length < source.length * .8, "Compact model must reduce transfer size");
  const destination = path.join(root, folder, compactName);
  await writeFile(destination + ".tmp", output);
  await rename(destination + ".tmp", destination);
  console.log(folder, "triangles", highTriangles, "to", compactTriangles, "bytes", source.length, "to", output.length);
}

for (const folder of ["exterior", "interior"]) await compactModel(folder);
