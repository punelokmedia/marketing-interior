import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

type Options = {
  /** Objects whose subtree must stay addressable, e.g. ceilings the explorer hides. */
  keep: (object: THREE.Object3D) => boolean;
  /** Objects with different tags are never merged; the merged mesh keeps the first member's name. */
  tag?: (object: THREE.Mesh) => string;
  /** Edge of the spatial cells that bound each batch of plain meshes, so frustum culling still works. */
  cell?: number;
  /**
   * Cell edge for instanced meshes. Their instances are small and spread over the
   * site, so coarser cells trade a little culled vertex work for far fewer draws.
   */
  instancedCell?: number;
};

const relative = new THREE.Matrix4();
const instance = new THREE.Matrix4();
const bounds = new THREE.Box3();
const center = new THREE.Vector3();

function layout(geometry: THREE.BufferGeometry) {
  if (geometry.groups.length || Object.keys(geometry.morphAttributes).length) return undefined;
  const attributes = Object.entries(geometry.attributes).sort(([a], [b]) => a.localeCompare(b));
  if (attributes.some(([, attribute]) => (attribute as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute)) return undefined;
  return (geometry.index ? "i" : "n") + attributes.map(([name, attribute]) =>
    `${name}:${attribute.itemSize}:${attribute.array.constructor.name}:${attribute.normalized}`).join(",");
}

/**
 * Merges static meshes that share a material into one draw per spatial cell:
 * plain meshes into a single geometry, and instanced meshes of the same
 * geometry into a single InstancedMesh. Transforms are baked relative to `root`.
 */
export function batchStaticMeshes(root: THREE.Object3D, { keep, tag = () => "", cell = 20, instancedCell = 64 }: Options) {
  root.updateMatrixWorld(true);
  const toRoot = root.matrixWorld.clone().invert();
  const users = new Map<THREE.BufferGeometry, number>();
  const groups = new Map<string, THREE.Mesh[]>();
  const excluded = new Set<THREE.Object3D>();

  root.traverse(object => {
    if (object.parent && excluded.has(object.parent)) excluded.add(object);
    else if (object !== root && keep(object)) excluded.add(object);
    if (!(object instanceof THREE.Mesh)) return;
    users.set(object.geometry, (users.get(object.geometry) ?? 0) + 1);
    if (excluded.has(object) || object.children.length || !object.visible || Array.isArray(object.material) ||
        object instanceof THREE.SkinnedMesh || (object instanceof THREE.InstancedMesh && object.instanceColor)) return;
    const signature = layout(object.geometry);
    if (!signature) return;
    relative.multiplyMatrices(toRoot, object.matrixWorld);
    if (object instanceof THREE.InstancedMesh) {
      object.computeBoundingBox();
      bounds.copy(object.boundingBox!).applyMatrix4(relative);
    } else {
      object.geometry.computeBoundingBox();
      bounds.copy(object.geometry.boundingBox!).applyMatrix4(relative);
    }
    bounds.getCenter(center).divideScalar(object instanceof THREE.InstancedMesh ? instancedCell : cell).floor();
    const kind = object instanceof THREE.InstancedMesh ? `instanced:${object.geometry.uuid}` : `mesh:${signature}`;
    const key = [kind, object.material.uuid, object.castShadow, object.receiveShadow, center.toArray().join(","), tag(object)].join("|");
    const group = groups.get(key);
    if (group) group.push(object);
    else groups.set(key, [object]);
  });

  let before = 0;
  let after = 0;
  for (const members of groups.values()) {
    before += members.length;
    if (members.length < 2) { after += members.length; continue; }
    const [first] = members;
    let merged: THREE.Mesh;
    if (first instanceof THREE.InstancedMesh) {
      const total = members.reduce((sum, mesh) => sum + (mesh as THREE.InstancedMesh).count, 0);
      const batch = new THREE.InstancedMesh(first.geometry, first.material, total);
      let next = 0;
      for (const mesh of members as THREE.InstancedMesh[]) {
        relative.multiplyMatrices(toRoot, mesh.matrixWorld);
        for (let i = 0; i < mesh.count; i++) {
          mesh.getMatrixAt(i, instance);
          batch.setMatrixAt(next++, instance.premultiply(relative));
        }
      }
      batch.instanceMatrix.needsUpdate = true;
      merged = batch;
    } else {
      const parts = members.map(mesh => {
        const geometry = mesh.geometry.clone();
        relative.multiplyMatrices(toRoot, mesh.matrixWorld);
        geometry.applyMatrix4(relative);
        // A mirrored transform reverses winding; restore it so front faces stay front faces.
        if (relative.determinant() < 0 && geometry.index) {
          const index = geometry.index.array;
          for (let i = 0; i < index.length; i += 3) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]];
        }
        return geometry;
      });
      const geometry = mergeGeometries(parts, false);
      parts.forEach(part => part.dispose());
      if (!geometry) { after += members.length; continue; }
      merged = new THREE.Mesh(geometry, first.material);
    }
    merged.name = first.name;
    merged.castShadow = first.castShadow;
    merged.receiveShadow = first.receiveShadow;
    if (merged instanceof THREE.InstancedMesh) merged.computeBoundingSphere();
    root.add(merged);
    for (const mesh of members) {
      mesh.removeFromParent();
      const remaining = users.get(mesh.geometry)! - 1;
      users.set(mesh.geometry, remaining);
      // Instanced batches reuse the source geometry; merged plain meshes own a new one.
      if (!remaining && !(first instanceof THREE.InstancedMesh)) mesh.geometry.dispose();
      if (mesh instanceof THREE.InstancedMesh) mesh.dispose();
    }
    after++;
  }
  return { before, after };
}
