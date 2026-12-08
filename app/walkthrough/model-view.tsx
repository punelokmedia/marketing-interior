"use client";

import { useEffect, useRef, useState } from "react";
import type { MotionValue } from "framer-motion";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import type { ModelAsset } from "./assets";
import styles from "./walkthrough.module.css";

export function disposeModel(model: THREE.Object3D) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  const bitmaps = new Set<ImageBitmap>();

  model.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    geometries.add(object.geometry);
    const meshMaterials = Array.isArray(object.material) ? object.material : [object.material];
    meshMaterials.forEach((material) => materials.add(material));
    if (object instanceof THREE.SkinnedMesh) object.skeleton.dispose();
  });

  materials.forEach((material) => {
    Object.values(material).forEach((value) => {
      if (value instanceof THREE.Texture) textures.add(value);
    });
    material.dispose();
  });
  textures.forEach((texture) => {
    if (texture.source.data instanceof ImageBitmap) bitmaps.add(texture.source.data);
    texture.dispose();
  });
  geometries.forEach((geometry) => geometry.dispose());
  bitmaps.forEach((bitmap) => bitmap.close());
}

export default function ModelView({ asset, progress }: { asset: ModelAsset; progress: MotionValue<number> }) {
  const host = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "unavailable">("loading");
  const [percent, setPercent] = useState<number>();
  const keys = asset.camera;
  const validPath = keys.length >= 2 && keys[0].at === 0 && keys.at(-1)?.at === 1 &&
    keys.every((key, index) => index === 0 || key.at > keys[index - 1].at);

  useEffect(() => {
    const element = host.current;
    if (!element || !validPath) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: false, antialias: true, powerPreference: "high-performance" });
    } catch {
      const notification = window.requestAnimationFrame(() => setStatus("unavailable"));
      return () => window.cancelAnimationFrame(notification);
    }

    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#2c2723");
    const camera = new THREE.PerspectiveCamera(45, 1, 0.075, 450);
    const positions = new THREE.CatmullRomCurve3(keys.map((key) => new THREE.Vector3(...key.position)));
    const targets = new THREE.CatmullRomCurve3(keys.map((key) => new THREE.Vector3(...key.target)));
    const target = new THREE.Vector3();

    let model: THREE.Object3D | undefined;
    let environment: THREE.DataTexture | undefined;
    let disposed = false;
    let failed = false;
    let visible = true;
    let frame = 0;
    let lastProgress = -1;

    element.appendChild(renderer.domElement);

    function fail() {
      if (disposed) return;
      failed = true;
      setStatus("unavailable");
      window.cancelAnimationFrame(frame);
      frame = 0;
    }

    function schedule() {
      if (!frame && model && visible && !document.hidden && !failed) frame = window.requestAnimationFrame(draw);
    }

    function draw() {
      frame = 0;
      const position = progress.get();
      if (lastProgress !== position) {
        lastProgress = position;
        const next = keys.findIndex((key) => key.at > lastProgress);
        const index = next === -1 ? keys.length - 2 : next - 1;
        const from = keys[index];
        const to = keys[index + 1];
        const weight = (lastProgress - from.at) / (to.at - from.at);
        const splinePosition = (index + weight) / (keys.length - 1);
        positions.getPoint(splinePosition, camera.position);
        camera.lookAt(targets.getPoint(splinePosition, target));
        camera.fov = THREE.MathUtils.lerp(from.fov ?? 45, to.fov ?? 45, weight);
        camera.updateProjectionMatrix();
        try {
          renderer.render(scene, camera);
        } catch {
          fail();
          return;
        }
      }
    }

    function resize() {
      if (!element) return;
      const { clientWidth, clientHeight } = element;
      if (!clientWidth || !clientHeight) return;
      const pixelBudget = 2_600_000;
      const ratio = Math.min(window.devicePixelRatio, 1.5, Math.sqrt(pixelBudget / (clientWidth * clientHeight)));
      renderer.setPixelRatio(ratio);
      renderer.setSize(clientWidth, clientHeight, false);
      camera.aspect = clientWidth / clientHeight;
      lastProgress = -1;
      schedule();
    }

    const sizeObserver = new ResizeObserver(resize);
    sizeObserver.observe(element);
    const visibilityObserver = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      schedule();
    });
    visibilityObserver.observe(element);
    renderer.domElement.addEventListener("webglcontextlost", fail);
    document.addEventListener("visibilitychange", schedule);
    const unsubscribe = progress.on("change", schedule);
    resize();

    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const modelRequest = loader.loadAsync(asset.src, (event) => {
      if (!disposed && !failed && event.lengthComputable && event.total > 0) {
        setPercent(Math.min(99, Math.round(event.loaded / event.total * 100)));
      }
    }).then((gltf) => {
      if (disposed || failed) {
        disposeModel(gltf.scene);
        return;
      }
      model = gltf.scene;
      scene.add(model);
    });

    const environmentRequest = asset.environment && new HDRLoader().loadAsync(asset.environment).then((texture) => {
      if (disposed || failed) {
        texture.dispose();
        return;
      }
      environment = texture;
      environment.mapping = THREE.EquirectangularReflectionMapping;
      scene.environment = environment;
    });

    void Promise.all([modelRequest, environmentRequest]).then(() => {
      if (disposed || failed) return;
      draw();
      if (!failed) setStatus("ready");
    }).catch(fail);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(frame);
      sizeObserver.disconnect();
      visibilityObserver.disconnect();
      unsubscribe();
      renderer.domElement.removeEventListener("webglcontextlost", fail);
      document.removeEventListener("visibilitychange", schedule);
      if (model) disposeModel(model);
      environment?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, [asset, keys, progress, validPath]);

  if (!validPath) return null;

  return (
    <>
      <div ref={host} className={styles.model} aria-hidden="true" data-ready={status === "ready"} />
      {status === "loading" && (
        <div className={styles.loading} role="progressbar" aria-label="Loading 3D view" aria-valuenow={percent}>
          {percent === undefined ? "Loading 3D view" : `Loading 3D view Â· ${percent}%`}
        </div>
      )}
    </>
  );
}

