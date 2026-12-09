import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { disposeModel } from "../../walkthrough/model-view";
import { applyReceiverBake, loadLightingTextures, type LightingProfile } from "./photographic-lighting";
import { batchStaticMeshes } from "./static-batching";

export type ResidenceFolder = "exterior" | "interior";
export type ResidenceAsset = Awaited<ReturnType<typeof loadResidenceAsset>>;
const modelRoot = "/residence/photographic-v1";
// Daylight from scripts/blender/publish-daylight-lighting.mjs: one sky for both scenes.
const lightingRoot = "/residence/daylight-v1";
// The folders are cached as immutable, so a model's name changes with its bytes.
// Keep in step with scripts/blender/publish-photographic-lighting.mjs and package-photographic-compact.mjs.
const modelFiles = {
  exterior: { full: "model-v2.glb", compact: "model-compact-v2.glb" },
  interior: { full: "model.glb", compact: "model-compact-v1.glb" },
} as const;
const roomCeilings = /^(living stepped ceiling|kitchen and dining ceiling|master false ceiling|wet-room ceiling|entry gallery ceiling|private hall ceiling)/i;
const neighborhood = /context|landscape|\|\s*site\s*\||boulevard|site subgrade|neighborhood side street/i;
/** Exterior context the walkthrough also shows through the apartment windows. */
export const isNeighborhoodMesh = (object: THREE.Object3D) => neighborhood.test(object.name.replaceAll("_", " "));
// Trees closer than this switch to their dense leaf set; compact packages ship only the sparse one.
const foliageNearDistance = 22;

/**
 * Lets input and rendering run between the stages of preparing a model. The apartment
 * loads in the background during the exterior part of the walkthrough, and its stages
 * together blocked scrolling for about two seconds on an integrated GPU.
 */
export function yieldToMain() {
  const { scheduler } = globalThis as { scheduler?: { yield?: () => Promise<void> } };
  return scheduler?.yield ? scheduler.yield() : new Promise<void>(resolve => setTimeout(resolve, 0));
}

// The walkthrough's two scenes and the explorer show the same daylight panorama. They
// share one decoded image, which each renderer uploads once.
const skies = new Map<string, { texture: Promise<THREE.Texture>; users: number }>();
function acquireSky(compact: boolean) {
  const url = `${lightingRoot}/sky-${compact ? 2048 : 4096}.webp`;
  let entry = skies.get(url);
  if (!entry) {
    const texture = fetch(url)
      .then(response => {
        if (!response.ok) throw new Error("Residence asset unavailable: sky");
        return response.blob();
      })
      .then(blob => createImageBitmap(blob, { imageOrientation: "flipY" }))
      .then(bitmap => {
        // Tone mapped at the exterior exposure when published, so it is drawn as is.
        const sky = new THREE.Texture(bitmap);
        sky.mapping = THREE.EquirectangularReflectionMapping;
        sky.colorSpace = THREE.SRGBColorSpace;
        sky.flipY = false;
        sky.generateMipmaps = false;
        sky.minFilter = THREE.LinearFilter;
        sky.needsUpdate = true;
        return sky;
      });
    entry = { texture, users: 0 };
    skies.set(url, entry);
    texture.catch(() => skies.delete(url));
  }
  entry.users++;
  const held = entry;
  let released = false;
  return {
    texture: held.texture,
    release() {
      if (released) return;
      released = true;
      if (--held.users > 0) return;
      if (skies.get(url) === held) skies.delete(url);
      held.texture.then(sky => {
        sky.dispose();
        (sky.image as ImageBitmap).close();
      }, () => {});
    },
  };
}

async function fetchResidenceFiles(folder: ResidenceFolder, compact: boolean, signal: AbortSignal) {
  async function request(url: string) {
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error(`Residence asset unavailable: ${url}`);
    return response;
  }
  const modelFile = modelFiles[folder][compact ? "compact" : "full"];
  const [geometry, hdr, exr, ao, profile] = await Promise.all([
    request(`${modelRoot}/${folder}/${modelFile}`).then(response => response.arrayBuffer()),
    request(`${lightingRoot}/environment.hdr`).then(response => response.arrayBuffer()),
    request(`${lightingRoot}/${folder}/bounce.exr`).then(response => response.arrayBuffer()),
    request(`${lightingRoot}/${folder}/occlusion.png`).then(response => response.blob()),
    request(`${lightingRoot}/${folder}/lighting.json`).then(response => response.json() as Promise<LightingProfile>),
  ]);
  signal.throwIfAborted();
  return { geometry, hdr, exr, ao, profile };
}

async function prepareResidence(
  geometry: ArrayBuffer,
  folder: ResidenceFolder,
  compact: boolean,
  anisotropy: number,
  signal: AbortSignal,
  profile: LightingProfile,
  lighting: ReturnType<typeof loadLightingTextures>,
) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const model = (await loader.parseAsync(geometry, `${modelRoot}/${folder}/`)).scene;
  try {
    await yieldToMain();
    signal.throwIfAborted();
    prepareModel(model, folder, compact, anisotropy);
    const foliage = createFoliageLod(model, compact ? 0 : foliageNearDistance);
    const rooms = folder === "interior" ? roomVolumes(model, profile) : [];
    await yieldToMain();
    signal.throwIfAborted();
    // Tree LOD pairs switch visibility and the explorer hides ceilings, so both stay separate.
    batchStaticMeshes(model, {
      keep: object => typeof object.userData.foliagePair === "number" || /ceiling/i.test(object.name),
      tag: object => isNeighborhoodMesh(object) ? "neighborhood" : "",
    });
    applyReceiverBake(model, profile, lighting, folder === "exterior" ? .55 : .60, rooms);
    return { model, foliage };
  } catch (error) {
    disposeModel(model);
    throw error;
  }
}

export async function loadResidenceAsset(
  folder: ResidenceFolder,
  compact: boolean,
  anisotropy: number,
  signal: AbortSignal,
) {
  const sky = acquireSky(compact);
  let files: Awaited<ReturnType<typeof fetchResidenceFiles>>;
  let skyTexture: THREE.Texture;
  let lighting: ReturnType<typeof loadLightingTextures>;
  try {
    [files, skyTexture] = await Promise.all([fetchResidenceFiles(folder, compact, signal), sky.texture]);
    const bitmap = await createImageBitmap(files.ao, { imageOrientation: "flipY", colorSpaceConversion: "none" });
    try {
      signal.throwIfAborted();
      lighting = loadLightingTextures(files.hdr, files.exr, bitmap);
    } catch (error) {
      bitmap.close();
      throw error;
    }
  } catch (error) {
    sky.release();
    throw error;
  }
  try {
    const { model, foliage } = await prepareResidence(files.geometry, folder, compact, anisotropy, signal, files.profile, lighting);
    return {
      model, lighting, foliage, profile: files.profile, sky: skyTexture,
      dispose() { disposeModel(model); lighting.dispose(); sky.release(); },
    };
  } catch (error) {
    lighting.dispose();
    sky.release();
    throw error;
  }
}

// The enclosed rooms span the apartment floor up to each room's ceiling. The
// browser has no baked sky visibility for walls and ceilings, so these volumes
// stand in for it: daylight from the HDR only reaches in through the openings.
function roomVolumes(model: THREE.Object3D, profile: LightingProfile) {
  const rooms: THREE.Box3[] = [];
  model.updateMatrixWorld(true);
  model.traverse(object => {
    if (!roomCeilings.test(object.name.replaceAll("_", " "))) return;
    const room = new THREE.Box3().setFromObject(object);
    if (room.isEmpty()) return;
    room.min.y = profile.heightRange[0] - .05;
    room.max.y += .12;
    room.expandByVector(new THREE.Vector3(.1, 0, .1));
    rooms.push(room);
  });
  return rooms;
}

// Pairs each tree placement with its far twin and shows one of them by camera distance.
function createFoliageLod(model: THREE.Object3D, nearDistance: number) {
  const pairs = new Map<number, { near?: THREE.Object3D; far?: THREE.Object3D }>();
  model.traverse(object => {
    const id = object.userData.foliagePair;
    if (typeof id !== "number") return;
    const pair = pairs.get(id) ?? {};
    pair[object.userData.foliageLod === "far" ? "far" : "near"] = object;
    pairs.set(id, pair);
  });
  model.updateMatrixWorld(true);
  const trees = [...pairs.values()].flatMap(({ near, far }) => near && far ? [{
    near, far, closeUp: true,
    bounds: new THREE.Box3().setFromObject(near).getBoundingSphere(new THREE.Sphere()),
  }] : []);
  function show(tree: typeof trees[number], closeUp: boolean) {
    tree.closeUp = closeUp;
    tree.near.visible = closeUp;
    tree.far.visible = !closeUp;
  }
  trees.forEach(tree => show(tree, false));
  // Both levels share leaf positions and canopy cover, so a cached shadow map stays valid.
  return {
    count: trees.length,
    update(position: THREE.Vector3) {
      for (const tree of trees) {
        // A margin keeps a tree from switching back and forth at the threshold.
        const distance = tree.bounds.distanceToPoint(position) - (tree.closeUp ? 3 : 0);
        const closeUp = nearDistance > 0 && distance < nearDistance;
        if (closeUp !== tree.closeUp) show(tree, closeUp);
      }
    },
  };
}

function prepareModel(model: THREE.Object3D, folder: ResidenceFolder, compact: boolean, anisotropy: number) {
  const configured = new Set<THREE.Material>();
  model.traverse(object => {
    if (object instanceof THREE.DirectionalLight) object.visible = false;
    if (folder === "interior" && (object instanceof THREE.PointLight || object instanceof THREE.SpotLight)) {
      object.intensity *= .10;
      object.castShadow = false;
    }
    if (!(object instanceof THREE.Mesh)) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      if (configured.has(material)) continue;
      configured.add(material);
      for (const value of Object.values(material)) {
        if (value instanceof THREE.Texture && value.generateMipmaps) value.anisotropy = anisotropy;
      }
      if (!(material instanceof THREE.MeshPhysicalMaterial)) continue;
      if (/luxury.*low-iron architectural glazing/i.test(material.name)) material.roughness = .101;
      if (/luxury.*laminated balustrade/i.test(material.name)) material.roughness = .061;
      if (/facade.*low-iron facade glazing/i.test(material.name)) material.roughness = .106;
      if (/silver mirror/i.test(material.name)) material.roughness = .024;
      if (/honed ivory marble/i.test(material.name)) material.roughness = .34;
      if (material.transmission > 0) thinGlass(material);
    }
    object.castShadow = materials.every(material =>
      !material.transparent && (!(material instanceof THREE.MeshPhysicalMaterial) || material.transmission === 0));
    object.receiveShadow = true;
  });
}

// Every transmissive material in these models is a thin pane without volume, where
// refraction contributes nothing visible. Transmission would make three.js render all
// opaque objects a second time into a refraction target. Instead the pane adds its
// Fresnel-weighted reflection at full strength and attenuates the scene behind it.
function thinGlass(material: THREE.MeshPhysicalMaterial) {
  const transmitted = material.transmission;
  material.color.multiplyScalar(1 - transmitted);
  material.opacity = 1 - transmitted * .9;
  material.transmission = 0;
  material.transparent = true;
  material.depthWrite = false;
  material.blending = THREE.CustomBlending;
  material.blendSrc = THREE.OneFactor;
  material.blendDst = THREE.OneMinusSrcAlphaFactor;
  // Both faces of a pane are the same surface; one pass halves its draws.
  material.forceSinglePass = true;
}

export function lightResidence(
  scene: THREE.Scene, sun: THREE.DirectionalLight, asset: ResidenceAsset, folder: ResidenceFolder,
) {
  const { lighting, profile } = asset;
  const exterior = folder === "exterior";
  // The sun-free HDR lights and reflects; the published panorama is what the camera sees.
  scene.environment = lighting.environment;
  scene.background = asset.sky;
  scene.environmentRotation.y = scene.backgroundRotation.y = profile.environmentYaw;
  scene.environmentIntensity = profile.environmentIntensity;
  scene.backgroundIntensity = 1;
  sun.color.fromArray(profile.sunColor);
  sun.intensity = profile.sunIntensity;
  sun.target.position.set(exterior ? 0 : 5.7, exterior ? 14 : 29.7, 0);
  sun.position.fromArray(profile.sunDirection).multiplyScalar(68).add(sun.target.position);
  const extent = exterior ? 25 : 11;
  Object.assign(sun.shadow.camera, { left: -extent, right: extent, top: extent, bottom: -extent, near: 1, far: 126 });
  sun.shadow.normalBias = exterior ? .02 : .009;
  sun.shadow.camera.updateProjectionMatrix();
  return 2 ** (profile.exposureEv - (exterior ? .24 : .18));
}
