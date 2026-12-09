// Level-of-detail reduction for modelled tree foliage.
//
// The source trees model every leaf as a separate 24-triangle surface. Collapsing
// vertices across those surfaces (meshopt's sloppy simplifier) merges unrelated
// leaves into large textured shards. These helpers instead reduce whole parts:
// each kept leaf becomes a two-triangle card that keeps its own UV island, and
// fewer, larger cards preserve the canopy's projected area. Branches drop the
// twigs the canopy hides and are simplified without merging separate parts.
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";

export const ready = Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);

function connectedParts(indices, vertexCount) {
  const parent = new Int32Array(vertexCount);
  for (let i = 0; i < vertexCount; i++) parent[i] = i;
  const find = vertex => {
    while (parent[vertex] !== vertex) vertex = parent[vertex] = parent[parent[vertex]];
    return vertex;
  };
  for (let t = 0; t < indices.length; t += 3) {
    const root = find(indices[t]);
    parent[find(indices[t + 1])] = root;
    parent[find(indices[t + 2])] = root;
  }
  const dense = new Map();
  const triangleCount = indices.length / 3;
  const partOf = new Int32Array(triangleCount);
  for (let t = 0; t < triangleCount; t++) {
    const root = find(indices[t * 3]);
    if (!dense.has(root)) dense.set(root, dense.size);
    partOf[t] = dense.get(root);
  }
  // Counting sort: triangles of part p are order[start[p] .. start[p + 1]).
  const start = new Int32Array(dense.size + 1);
  for (let t = 0; t < triangleCount; t++) start[partOf[t] + 1]++;
  for (let p = 0; p < dense.size; p++) start[p + 1] += start[p];
  const cursor = start.slice(0, -1);
  const order = new Int32Array(triangleCount);
  for (let t = 0; t < triangleCount; t++) order[cursor[partOf[t]]++] = t;
  return { count: dense.size, start, order };
}

// Deterministic per-part value in [0, 1): the same leaves survive in every
// LOD whose keep fraction is at least as large, so switching LODs only thins.
function rank(part, seed) {
  let h = Math.imul(part ^ seed, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

const sub = (a, i, b, j) => [a[i * 3] - b[j * 3], a[i * 3 + 1] - b[j * 3 + 1], a[i * 3 + 2] - b[j * 3 + 2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const length = a => Math.hypot(a[0], a[1], a[2]);
const normalize = a => { const l = length(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/**
 * @param {{ indices: Uint32Array, positions: Float32Array, uvs: Float32Array }} mesh
 * @param {{ keep: number, seed?: number, outward?: number, maxScale?: number }} options
 *   keep: fraction of leaves retained. outward: blend of the crown's radial
 *   direction into each card's normal, which gives the canopy soft, volumetric shading.
 */
export function leafCards(mesh, { keep, seed = 0x5eed, outward = .62, maxScale = 4.5 }) {
  const { indices, positions, uvs } = mesh;
  const parts = connectedParts(indices, positions.length / 3);
  const centroid = new Float64Array(parts.count * 3);
  const stamp = new Int32Array(positions.length / 3).fill(-1);
  const verticesOf = part => {
    const list = [];
    for (let k = parts.start[part]; k < parts.start[part + 1]; k++) {
      const t = parts.order[k];
      for (let c = 0; c < 3; c++) {
        const v = indices[t * 3 + c];
        if (stamp[v] !== part) { stamp[v] = part; list.push(v); }
      }
    }
    return list;
  };
  const crown = [0, 0, 0];
  for (let part = 0; part < parts.count; part++) {
    const list = verticesOf(part);
    for (const v of list) for (let a = 0; a < 3; a++) centroid[part * 3 + a] += positions[v * 3 + a] / list.length;
    for (let a = 0; a < 3; a++) crown[a] += centroid[part * 3 + a] / parts.count;
  }
  stamp.fill(-1);

  const outPositions = [];
  const outNormals = [];
  const outUvs = [];
  const outIndices = [];
  const center = [0, 0, 0];
  let kept = 0;
  for (let part = 0; part < parts.count; part++) {
    if (rank(part, seed) >= keep) continue;
    const list = verticesOf(part);
    for (let a = 0; a < 3; a++) center[a] = centroid[part * 3 + a];
    let area = 0;
    let faceNormal = [0, 0, 0];
    for (let k = parts.start[part]; k < parts.start[part + 1]; k++) {
      const t = parts.order[k];
      const n = cross(sub(positions, indices[t * 3 + 1], positions, indices[t * 3]),
        sub(positions, indices[t * 3 + 2], positions, indices[t * 3]));
      area += length(n) / 2;
      faceNormal = [faceNormal[0] + n[0], faceNormal[1] + n[1], faceNormal[2] + n[2]];
    }
    const at = v => [positions[v * 3] - center[0], positions[v * 3 + 1] - center[1], positions[v * 3 + 2] - center[2]];
    // The leaf's long axis runs between its two most distant vertices.
    let a = list[0];
    for (const v of list) if (length(at(v)) > length(at(a))) a = v;
    let b = a;
    for (const v of list) if (length(sub(positions, v, positions, a)) > length(sub(positions, b, positions, a))) b = v;
    const axis = normalize(sub(positions, b, positions, a));
    let normal = normalize(faceNormal);
    if (!length(faceNormal)) continue;
    const across = normalize(cross(normal, axis));
    let tip = list[0], base = list[0], left = list[0], right = list[0];
    for (const v of list) {
      const p = at(v);
      if (dot(p, axis) > dot(at(tip), axis)) tip = v;
      if (dot(p, axis) < dot(at(base), axis)) base = v;
      if (dot(p, across) > dot(at(left), across)) left = v;
      if (dot(p, across) < dot(at(right), across)) right = v;
    }
    const cardArea = length(cross(sub(positions, tip, positions, base), sub(positions, left, positions, right))) / 2;
    if (cardArea < 1e-10 || new Set([tip, base, left, right]).size < 4) continue;
    const scale = Math.min(maxScale, Math.sqrt(area / (keep * cardArea)));
    let radial = normalize([center[0] - crown[0], (center[1] - crown[1]) * .8, center[2] - crown[2]]);
    if (!length(radial)) radial = normal;
    if (dot(normal, radial) < 0) normal = normal.map(x => -x);
    const shading = normalize(normal.map((x, i) => x * (1 - outward) + radial[i] * outward));
    const first = outPositions.length / 3;
    for (const v of [tip, left, base, right]) {
      const p = at(v);
      outPositions.push(center[0] + p[0] * scale, center[1] + p[1] * scale, center[2] + p[2] * scale);
      outNormals.push(...shading);
      outUvs.push(uvs[v * 2], uvs[v * 2 + 1]);
    }
    // Wind the card so its front face looks out of the crown.
    const p0 = outPositions.slice(first * 3, first * 3 + 3);
    const winding = dot(cross(
      [outPositions[first * 3 + 3] - p0[0], outPositions[first * 3 + 4] - p0[1], outPositions[first * 3 + 5] - p0[2]],
      [outPositions[first * 3 + 6] - p0[0], outPositions[first * 3 + 7] - p0[1], outPositions[first * 3 + 8] - p0[2]]), shading);
    if (winding >= 0) outIndices.push(first, first + 1, first + 2, first, first + 2, first + 3);
    else outIndices.push(first, first + 2, first + 1, first, first + 3, first + 2);
    kept++;
  }
  return optimize({
    indices: new Uint32Array(outIndices),
    attributes: {
      POSITION: [new Float32Array(outPositions), 3],
      NORMAL: [new Float32Array(outNormals), 3],
      TEXCOORD_0: [new Float32Array(outUvs), 2],
    },
  }, { parts: parts.count, kept });
}

/**
 * Keeps parts whose bounding-box diagonal is at least minExtent, then simplifies
 * them without joining separate parts.
 * @param {{ indices: Uint32Array, positions: Float32Array, attributes: Record<string, [Float32Array, number]> }} mesh
 */
export function reduceParts(mesh, { minExtent = 0, targetTriangles, error = .02 }) {
  const { indices, positions } = mesh;
  let selected = indices;
  if (minExtent > 0) {
    const parts = connectedParts(indices, positions.length / 3);
    const list = [];
    for (let part = 0; part < parts.count; part++) {
      const min = [Infinity, Infinity, Infinity];
      const max = [-Infinity, -Infinity, -Infinity];
      for (let k = parts.start[part]; k < parts.start[part + 1]; k++) {
        const t = parts.order[k];
        for (let c = 0; c < 3; c++) {
          const v = indices[t * 3 + c];
          for (let a = 0; a < 3; a++) {
            min[a] = Math.min(min[a], positions[v * 3 + a]);
            max[a] = Math.max(max[a], positions[v * 3 + a]);
          }
        }
      }
      if (Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) < minExtent) continue;
      for (let k = parts.start[part]; k < parts.start[part + 1]; k++) {
        const t = parts.order[k];
        list.push(indices[t * 3], indices[t * 3 + 1], indices[t * 3 + 2]);
      }
    }
    selected = new Uint32Array(list);
  }
  if (selected.length > targetTriangles * 3) {
    [selected] = MeshoptSimplifier.simplify(selected, positions, 3, targetTriangles * 3, error, ["Prune"]);
  }
  return optimize({ indices: selected, attributes: mesh.attributes }, {});
}

// Drops unused vertices and orders vertices and triangles for the GPU cache and Meshopt compression.
function optimize({ indices, attributes }, stats) {
  const [remap, vertexCount] = MeshoptEncoder.reorderMesh(indices, true, true);
  const output = {};
  for (const [name, [array, width]] of Object.entries(attributes)) {
    const values = new array.constructor(vertexCount * width);
    for (let old = 0; old < remap.length; old++) {
      if (remap[old] !== 0xffffffff) values.set(array.subarray(old * width, (old + 1) * width), remap[old] * width);
    }
    output[name] = [values, width];
  }
  return {
    indices: vertexCount <= 65536 ? new Uint16Array(indices) : indices,
    attributes: output,
    vertexCount,
    triangles: indices.length / 3,
    ...stats,
  };
}

/**
 * Meshopt-encodes a vertex or index stream for EXT_meshopt_compression.
 * A float stream given filterBits is first quantized by the exponential filter.
 */
export function encode(array, width, index, filterBits) {
  const stride = array.BYTES_PER_ELEMENT * width;
  const count = array.length / width;
  const filter = !index && filterBits && array instanceof Float32Array ? "EXPONENTIAL" : "NONE";
  const bytes = filter === "EXPONENTIAL"
    ? MeshoptEncoder.encodeFilterExp(array, count, stride, filterBits)
    : new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
  return { data: MeshoptEncoder.encodeGltfBuffer(bytes, count, stride, index ? "TRIANGLES" : "ATTRIBUTES"), stride, count, filter };
}
