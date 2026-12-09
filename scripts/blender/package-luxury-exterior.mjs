import assert from "node:assert/strict";
import { readFile, writeFile, rename } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { MeshoptSimplifier } from "three/addons/libs/meshopt_simplifier.module.js";
import * as foliage from "./foliage-lod.mjs";

const directory = path.resolve(import.meta.dirname, "../../assets/luxury-exterior");
// Fraction of leaves kept in the near and far tree LODs. The browser switches
// per tree by camera distance and enlarges the kept leaves to hold canopy cover.
const treeLods = [
  { name: "near", leaves: { "island_tree_01_leaves": 1 / 3, "island_tree_03_leaves": 1 / 4 }, twig: .1, branches: 16000, trunk: 12000 },
  { name: "far", leaves: { "island_tree_01_leaves": 1 / 12, "island_tree_03_leaves": 1 / 14 }, twig: .22, branches: 3600, trunk: 4200 },
];
const source = await readFile(path.join(directory, "benz-residence-exterior-source.glb"));
assert.equal(source.toString("ascii", 0, 4), "glTF");
assert.equal(source.readUInt32LE(8), source.length);
const jsonLength = source.readUInt32LE(12);
const gltf = JSON.parse(source.subarray(20, 20 + jsonLength));
const input = source.subarray(28 + jsonLength);
const compression = "EXT_meshopt_compression";
const replacements = new Map();
const encodedViews = new Map();
await Promise.all([MeshoptDecoder.ready, MeshoptSimplifier.ready, foliage.ready]);

function bytesFor(view) {
  const compressed = view.extensions?.[compression];
  if (!compressed) {
    assert.equal(view.buffer, 0);
    const offset = view.byteOffset ?? 0;
    return input.subarray(offset, offset + view.byteLength);
  }
  assert.equal(compressed.buffer, 0);
  const target = new Uint8Array(compressed.count * compressed.byteStride);
  const offset = compressed.byteOffset ?? 0;
  MeshoptDecoder.decodeGltfBuffer(target, compressed.count, compressed.byteStride,
    input.subarray(offset, offset + compressed.byteLength), compressed.mode, compressed.filter);
  return target;
}

function accessorArray(index, Type, stride = 1) {
  const accessor = gltf.accessors[index];
  const view = gltf.bufferViews[accessor.bufferView];
  assert(!accessor.sparse && (!view.byteStride || view.byteStride === Type.BYTES_PER_ELEMENT * stride));
  const data = bytesFor(view);
  const offset = accessor.byteOffset ?? 0;
  return new Type(data.buffer.slice(data.byteOffset + offset,
    data.byteOffset + offset + accessor.count * stride * Type.BYTES_PER_ELEMENT));
}

function replaceAccessor(index, data, count) {
  const accessor = gltf.accessors[index];
  accessor.bufferView = gltf.bufferViews.length;
  accessor.byteOffset = 0;
  accessor.count = count;
  gltf.bufferViews.push({ buffer: 0, byteLength: data.byteLength });
  replacements.set(accessor.bufferView, Buffer.from(data.buffer));
}

// Writes a Meshopt-compressed accessor, replacing an existing accessor in place
// so the source data it referenced is not carried into the web package.
const filterBits = { POSITION: 18, NORMAL: 12, TEXCOORD_0: 16 };
function storeAccessor(array, width, { index = false, reuse, bits } = {}) {
  const { data, stride, count, filter } = foliage.encode(array, width, index, bits);
  const fallback = gltf.buffers[1];
  assert(fallback.extensions?.[compression]?.fallback);
  const view = gltf.bufferViews.push({
    buffer: 1, byteOffset: fallback.byteLength, byteLength: array.byteLength, target: index ? 34963 : 34962,
    extensions: { [compression]: { buffer: 0, byteLength: data.length, byteStride: stride, count, mode: index ? "TRIANGLES" : "ATTRIBUTES", filter } },
  }) - 1;
  fallback.byteLength += (array.byteLength + 3) & ~3;
  encodedViews.set(view, data);
  const accessor = reuse === undefined ? {} : gltf.accessors[reuse];
  for (const key of ["byteOffset", "min", "max", "normalized", "sparse"]) delete accessor[key];
  Object.assign(accessor, {
    bufferView: view, count,
    componentType: index ? (array instanceof Uint16Array ? 5123 : 5125) : 5126,
    type: index ? "SCALAR" : ["", "SCALAR", "VEC2", "VEC3", "VEC4"][width],
  });
  if (!index && width === 3) {
    accessor.min = [0, 1, 2].map(axis => array.reduce((low, value, i) => i % 3 === axis ? Math.min(low, value) : low, Infinity));
    accessor.max = [0, 1, 2].map(axis => array.reduce((high, value, i) => i % 3 === axis ? Math.max(high, value) : high, -Infinity));
  }
  return reuse ?? gltf.accessors.push(accessor) - 1;
}

function readPrimitive(primitive) {
  const indexAccessor = gltf.accessors[primitive.indices];
  const indices = Uint32Array.from(accessorArray(primitive.indices, indexAccessor.componentType === 5125 ? Uint32Array : Uint16Array));
  const attributes = {};
  for (const [name, index] of Object.entries(primitive.attributes)) {
    const accessor = gltf.accessors[index];
    assert.equal(accessor.componentType, 5126);
    const width = { VEC2: 2, VEC3: 3, VEC4: 4 }[accessor.type];
    attributes[name] = [accessorArray(index, Float32Array, width), width];
  }
  return { indices, positions: attributes.POSITION[0], uvs: attributes.TEXCOORD_0?.[0], attributes };
}

let sourcePlantTriangles = 0;
let webPlantTriangles = 0;
let treePairs = 0;
for (const [meshIndex, mesh] of [...gltf.meshes.entries()]) {
  const triangles = mesh.primitives.reduce((sum, item) => sum + gltf.accessors[item.indices].count / 3, 0);
  if (triangles >= 1_000_000 && /^(mesh|island_trees_01_blockout_cleaned)\.\d+$/.test(mesh.name)) {
    const sources = mesh.primitives.map(readPrimitive);
    const levels = treeLods.map((lod, level) => mesh.primitives.map((primitive, i) => {
      const material = gltf.materials[primitive.material]?.name ?? "";
      const source = sources[i];
      const reduced = lod.leaves[material]
        ? foliage.leafCards(source, { keep: lod.leaves[material] })
        : foliage.reduceParts(source, /_branches$/.test(material)
          ? { minExtent: lod.twig, targetTriangles: lod.branches }
          : { targetTriangles: lod.trunk, error: .01 });
      console.log(`${mesh.name} ${lod.name} ${material}: ${source.indices.length / 3} → ${reduced.triangles} triangles` +
        (reduced.parts ? ` (${reduced.kept} of ${reduced.parts} leaves)` : ""));
      if (!level) {
        sourcePlantTriangles += source.indices.length / 3;
        webPlantTriangles += reduced.triangles;
      }
      // The near level replaces the source accessors; the far level adds its own.
      const attributes = Object.fromEntries(Object.entries(reduced.attributes).map(([name, [array, width]]) =>
        [name, storeAccessor(array, width, { reuse: level ? undefined : primitive.attributes[name], bits: filterBits[name] })]));
      const indices = storeAccessor(reduced.indices, 1, { index: true, reuse: level ? undefined : primitive.indices });
      return { ...primitive, attributes, indices };
    }));
    mesh.primitives = levels[0];
    mesh.extras = { ...mesh.extras, foliageLod: "near" };
    const farMesh = gltf.meshes.push({ name: `${mesh.name} far`, primitives: levels[1], extras: { foliageLod: "far" } }) - 1;
    // Each placement gets a far twin with the same transform and instance attributes.
    const placements = gltf.nodes.flatMap((node, index) => node.mesh === meshIndex ? [index] : []);
    for (const nodeIndex of placements) {
      const node = gltf.nodes[nodeIndex];
      node.extras = { ...node.extras, foliageLod: "near", foliagePair: treePairs };
      const far = structuredClone(node);
      delete far.children;
      Object.assign(far, { mesh: farMesh, name: `${node.name ?? "Tree"} far`, extras: { ...node.extras, foliageLod: "far" } });
      const farIndex = gltf.nodes.push(far) - 1;
      const parent = gltf.nodes.find(candidate => candidate.children?.includes(nodeIndex));
      if (parent) parent.children.push(farIndex);
      else gltf.scenes.forEach(scene => { if (scene.nodes.includes(nodeIndex)) scene.nodes.push(farIndex); });
      treePairs++;
    }
    continue;
  }
  for (const primitive of mesh.primitives) {
    const indexAccessor = gltf.accessors[primitive.indices];
    const material = gltf.materials[primitive.material]?.name ?? "";
    const shrub = /^(shrub_|potted_plant_01_leaves)/.test(material);
    const groundCover = /^(grass_medium_|flower_gazania)/.test(material);
    if (!shrub && !groundCover) continue;
    const budget = shrub ? 1800 : 240;
    if (indexAccessor.count <= budget * 3) continue;
    const indices = accessorArray(primitive.indices, indexAccessor.componentType === 5125 ? Uint32Array : Uint16Array);
    const positions = accessorArray(primitive.attributes.POSITION, Float32Array, 3);
    const [simplified] = MeshoptSimplifier.simplifySloppy(indices, positions, 3, null, budget * 3, 0.15);
    assert(simplified.length > 0);

    const remap = new Int32Array(positions.length / 3).fill(-1);
    const used = [];
    const compact = new Uint16Array(simplified.length);
    for (let i = 0; i < simplified.length; i++) {
      const old = simplified[i];
      if (remap[old] < 0) {
        remap[old] = used.length;
        used.push(old);
      }
      compact[i] = remap[old];
    }
    assert(used.length <= 65_536);
    for (const [attribute, index] of Object.entries(primitive.attributes)) {
      const accessor = gltf.accessors[index];
      const stride = Number(accessor.type.at(-1));
      const Type = { 5121: Uint8Array, 5123: Uint16Array, 5126: Float32Array }[accessor.componentType];
      assert(Type && stride >= 2 && stride <= 4);
      const values = attribute === "POSITION" ? positions : accessorArray(index, Type, stride);
      const output = new Type(used.length * stride);
      used.forEach((old, i) => output.set(values.subarray(old * stride, (old + 1) * stride), i * stride));
      replaceAccessor(index, output, used.length);
      if (attribute === "POSITION") {
        const min = [Infinity, Infinity, Infinity];
        const max = [-Infinity, -Infinity, -Infinity];
        for (let i = 0; i < output.length; i++) {
          min[i % 3] = Math.min(min[i % 3], output[i]);
          max[i % 3] = Math.max(max[i % 3], output[i]);
        }
        Object.assign(gltf.accessors[index], { min, max });
      }
    }
    replaceAccessor(primitive.indices, compact, compact.length);
    delete indexAccessor.min;
    delete indexAccessor.max;
    indexAccessor.componentType = 5123;
    sourcePlantTriangles += indices.length / 3;
    webPlantTriangles += compact.length / 3;
  }
}
assert(sourcePlantTriangles > 0 && webPlantTriangles < sourcePlantTriangles / 10 && treePairs > 0);

// Blender can emit an empty texture record for a node graph it cannot bake.
const textureRemap = new Map();
gltf.textures = gltf.textures.filter((texture, index) => {
  if (texture.source === undefined && texture.extensions?.EXT_texture_webp?.source === undefined) return false;
  textureRemap.set(index, textureRemap.size);
  return true;
});
const closeUpImages = new Set();
function repairMaterials(data, closeUp) {
  for (const [key, item] of Object.entries(data)) {
    if (!item || typeof item !== "object") continue;
    if (key.endsWith("Texture") && Number.isInteger(item.index)) {
      if (!textureRemap.has(item.index)) {
        delete data[key];
      } else {
        item.index = textureRemap.get(item.index);
        const texture = gltf.textures[item.index];
        if (closeUp) closeUpImages.add(texture.extensions?.EXT_texture_webp?.source ?? texture.source);
      }
    } else {
      repairMaterials(item, closeUp);
    }
  }
}
gltf.materials.forEach(material => repairMaterials(material, /^(Luxury|Facade|Site \| fan-laid)/.test(material.name)));

const imageAlpha = [];
for (const [index, image] of gltf.images.entries()) {
  const view = gltf.bufferViews[image.bufferView];
  const pixels = sharp(bytesFor(view));
  const { width, height, format, hasAlpha } = await pixels.metadata();
  imageAlpha[index] = hasAlpha;
  const size = closeUpImages.has(index) ? 1024 : 512;
  if (["webp", "png", "jpeg"].includes(format) && Math.max(width, height) > size) {
    replacements.set(image.bufferView, await pixels.resize({
      width: size, height: size, fit: "inside", withoutEnlargement: true,
    }).toFormat(format, { quality: 83 }).toBuffer());
  }
}

// Blender marks the plant libraries BLEND or MASK although their colour maps
// carry no alpha. Blending them disables depth writes, so leaves sort as shards.
let opaqueMaterials = 0;
for (const material of gltf.materials) {
  if (!material.alphaMode || material.alphaMode === "OPAQUE") continue;
  if ((material.pbrMetallicRoughness?.baseColorFactor?.[3] ?? 1) < 1) continue;
  const texture = gltf.textures[material.pbrMetallicRoughness?.baseColorTexture?.index];
  if (texture && imageAlpha[texture.extensions?.EXT_texture_webp?.source ?? texture.source] !== false) continue;
  delete material.alphaMode;
  delete material.alphaCutoff;
  opaqueMaterials++;
}

const references = [...gltf.accessors, ...gltf.images].filter(item => item.bufferView !== undefined);
const usedViews = [...new Set(references.map(item => item.bufferView))].sort((a, b) => a - b);
const viewRemap = new Map();
const chunks = [];
let byteOffset = 0;
function append(bytes) {
  const offset = byteOffset;
  const padding = (4 - bytes.byteLength % 4) % 4;
  chunks.push(bytes, Buffer.alloc(padding));
  byteOffset += bytes.byteLength + padding;
  return offset;
}
const views = usedViews.map((index, outputIndex) => {
  viewRemap.set(index, outputIndex);
  const view = gltf.bufferViews[index];
  const replacement = replacements.get(index);
  if (replacement) return { buffer: 0, byteOffset: append(replacement), byteLength: replacement.length };
  const compressed = view.extensions?.[compression];
  if (encodedViews.has(index)) {
    compressed.byteOffset = append(encodedViews.get(index));
  } else if (compressed) {
    const start = compressed.byteOffset ?? 0;
    compressed.byteOffset = append(input.subarray(start, start + compressed.byteLength));
  } else {
    view.byteOffset = append(bytesFor(view));
  }
  return view;
});
references.forEach(item => { item.bufferView = viewRemap.get(item.bufferView); });
gltf.bufferViews = views;
gltf.buffers[0].byteLength = byteOffset;
const json = Buffer.from(JSON.stringify(gltf));
const paddedJson = Buffer.concat([json, Buffer.alloc((4 - json.length % 4) % 4, 0x20)]);
const header = Buffer.alloc(12);
header.write("glTF");
header.writeUInt32LE(2, 4);
header.writeUInt32LE(28 + paddedJson.length + byteOffset, 8);
const jsonHeader = Buffer.alloc(8);
jsonHeader.writeUInt32LE(paddedJson.length);
jsonHeader.write("JSON", 4);
const binHeader = Buffer.alloc(8);
binHeader.writeUInt32LE(byteOffset);
binHeader.writeUInt32LE(0x004e4942, 4);
const output = Buffer.concat([header, jsonHeader, paddedJson, binHeader, ...chunks]);
const destination = path.join(directory, "benz-residence-exterior-web.glb");
await writeFile(destination + ".tmp", output);
await rename(destination + ".tmp", destination);
console.log("Plant triangles", sourcePlantTriangles, "→", webPlantTriangles, "| tree LOD pairs", treePairs,
  "| opaque plant materials", opaqueMaterials, "| GLB", output.length, "bytes");
