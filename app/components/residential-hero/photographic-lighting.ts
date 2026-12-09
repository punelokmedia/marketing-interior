import * as THREE from "three";
import { EXRLoader } from "three/addons/loaders/EXRLoader.js";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";

type Triple = [number, number, number];

export type LightingProfile = {
  environmentIntensity: number;
  environmentYaw: number;
  exposureEv: number;
  sunDirection: Triple;
  sunColor: Triple;
  sunIntensity: number;
  rectangle: [number, number, number, number];
  heightRange: [number, number];
};

export function loadLightingTextures(hdr: ArrayBuffer, exr: ArrayBuffer, bitmap: ImageBitmap) {
  const sky = new HDRLoader().parse(hdr);
  const environment = new THREE.DataTexture(sky.data, sky.width, sky.height, THREE.RGBAFormat, sky.type);
  environment.mapping = THREE.EquirectangularReflectionMapping;
  environment.colorSpace = THREE.LinearSRGBColorSpace;
  environment.flipY = sky.flipY ?? true;
  environment.minFilter = environment.magFilter = THREE.LinearFilter;
  environment.needsUpdate = true;

  const light = new EXRLoader().parse(exr);
  const bounce = new THREE.DataTexture(light.data, light.width, light.height, light.format, light.type);
  bounce.colorSpace = THREE.LinearSRGBColorSpace;
  bounce.minFilter = bounce.magFilter = THREE.LinearFilter;
  bounce.needsUpdate = true;

  const occlusion = new THREE.Texture(bitmap);
  occlusion.colorSpace = THREE.NoColorSpace;
  occlusion.flipY = false;
  occlusion.generateMipmaps = false;
  occlusion.minFilter = occlusion.magFilter = THREE.LinearFilter;
  occlusion.needsUpdate = true;

  return {
    environment,
    bounce,
    occlusion,
    dispose() {
      environment.dispose();
      bounce.dispose();
      occlusion.dispose();
      bitmap.close();
    },
  };
}

// Share of the HDR environment that still reaches surfaces inside an enclosed room.
// Cycles traces sky light through the window openings; without that visibility the
// browser lit walls and ceilings from every direction, which flattened the rooms.
const roomSkyDiffuse = .34;
const roomSkySpecular = .58;

export function applyReceiverBake(
  model: THREE.Object3D,
  profile: LightingProfile,
  textures: ReturnType<typeof loadLightingTextures>,
  diffuseBalance = 1,
  rooms: THREE.Box3[] = [],
) {
  const materials = new Map<THREE.MeshStandardMaterial, boolean>();
  model.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    const assigned = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of assigned) {
      if (!(material instanceof THREE.MeshStandardMaterial)) continue;
      const receivesBake = /oak plank flooring|honed|limestone|paving|flagstone|mineral podium|concrete/i.test(material.name);
      materials.set(material, receivesBake);
    }
  });
  const rectangle = new THREE.Vector4(...profile.rectangle);
  const heights = new THREE.Vector2(...profile.heightRange);

  const roomMin = rooms.map(room => room.min);
  const roomMax = rooms.map(room => room.max);

  for (const [material, receivesBake] of materials) {
    const roomKey = rooms.length ? `-rooms${rooms.length}` : "";
    material.customProgramCacheKey = () => (receivesBake ? "benz-static-receiver-v1" : "benz-hdr-balance-v1") + roomKey;
    material.onBeforeCompile = (shader) => {
      shader.uniforms.benzDiffuseBalance = { value: diffuseBalance };
      let skyVisibility = "";
      if (rooms.length) {
        shader.uniforms.benzRoomMin = { value: roomMin };
        shader.uniforms.benzRoomMax = { value: roomMax };
        skyVisibility = `
          float benzRoom = 0.0;
          for (int i = 0; i < ${rooms.length}; ++i) {
            vec3 benzInset = min(benzWorldPosition - benzRoomMin[i], benzRoomMax[i] - benzWorldPosition);
            benzRoom = max(benzRoom, smoothstep(-0.45, 0.0, min(benzInset.x, benzInset.z)) * step(0.0, benzInset.y));
          }
          iblIrradiance *= mix(1.0, ${roomSkyDiffuse.toFixed(3)}, benzRoom);
          #if defined( RE_IndirectSpecular )
            radiance *= mix(1.0, ${roomSkySpecular.toFixed(3)}, benzRoom);
            clearcoatRadiance *= mix(1.0, ${roomSkySpecular.toFixed(3)}, benzRoom);
          #endif`;
      }
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform float benzDiffuseBalance;")
        .replace("#include <lights_fragment_maps>", `#include <lights_fragment_maps>\niblIrradiance *= benzDiffuseBalance;${skyVisibility}`);
      if (receivesBake || rooms.length) {
        shader.vertexShader = shader.vertexShader.replace("#include <common>", `
          #include <common>
          varying vec3 benzWorldPosition;
        `).replace("#include <project_vertex>", `
          vec4 benzReceiverPosition = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            benzReceiverPosition = instanceMatrix * benzReceiverPosition;
          #endif
          benzWorldPosition = (modelMatrix * benzReceiverPosition).xyz;
          #include <project_vertex>
        `);
        shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `
          #include <common>
          varying vec3 benzWorldPosition;
          ${rooms.length ? `uniform vec3 benzRoomMin[${rooms.length}];\nuniform vec3 benzRoomMax[${rooms.length}];` : ""}
        `);
      }
      if (!receivesBake) return;
      shader.uniforms.benzBakeRectangle = { value: rectangle };
      shader.uniforms.benzBakeHeights = { value: heights };
      shader.uniforms.benzBounce = { value: textures.bounce };
      shader.uniforms.benzOcclusion = { value: textures.occlusion };
      shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `
        #include <common>
        uniform vec4 benzBakeRectangle;
        uniform vec2 benzBakeHeights;
        uniform sampler2D benzBounce;
        uniform sampler2D benzOcclusion;
      `).replace("#include <aomap_fragment>", `
        #include <aomap_fragment>
        vec2 benzBakeUv = (vec2(benzWorldPosition.x, -benzWorldPosition.z) - benzBakeRectangle.xy)
          / (benzBakeRectangle.zw - benzBakeRectangle.xy);
        vec2 benzEdgeDistance = min(benzBakeUv, 1.0 - benzBakeUv);
        float benzInside = smoothstep(0.0, 0.035, min(benzEdgeDistance.x, benzEdgeDistance.y));
        float benzLevel = smoothstep(benzBakeHeights.x - 0.014, benzBakeHeights.x, benzWorldPosition.y)
          * (1.0 - smoothstep(benzBakeHeights.y, benzBakeHeights.y + 0.014, benzWorldPosition.y));
        float benzUp = smoothstep(0.65, 0.92, dot(geometryNormal, transformDirection(vec3(0.0, 1.0, 0.0), viewMatrix)));
        float benzWeight = benzInside * benzLevel * benzUp;
        if (benzWeight > 0.0) {
          float benzAo = texture2D(benzOcclusion, benzBakeUv).r;
          vec3 benzIndirect = clamp(texture2D(benzBounce, benzBakeUv).rgb, vec3(0.0), vec3(2.0));
          reflectedLight.indirectDiffuse *= mix(1.0, mix(0.28, 1.0, benzAo), benzWeight);
          reflectedLight.indirectDiffuse += benzIndirect * material.diffuseColor * (0.65 * benzWeight);
          reflectedLight.indirectSpecular *= mix(1.0, mix(0.7, 1.0, benzAo), benzWeight);
        }
      `);
    };
    material.needsUpdate = true;
  }
}
