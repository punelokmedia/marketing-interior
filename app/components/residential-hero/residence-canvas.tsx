"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { disposeModel } from "../../walkthrough/model-view";
import styles from "./hero.module.css";

const views = {
  Exterior: { camera: [35, 24, 53], target: [0, 14.5, 0] },
  Apartment: { camera: [10.3, 42.2, 3.1], target: [6.3, 29.1, -.15] },
} as const;

export default function ResidenceCanvas() {
  const host = useRef<HTMLDivElement>(null);
  const changeView = useRef<(name: keyof typeof views) => void>(() => {});
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [view, setView] = useState<keyof typeof views>("Exterior");

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "low-power" });
    } catch {
      const timer = requestAnimationFrame(() => setStatus("failed"));
      return () => cancelAnimationFrame(timer);
    }

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#aeb8c2");
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    const camera = new THREE.PerspectiveCamera(43, 1, .08, 300);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.minDistance = 2;
    controls.maxDistance = 130;
    controls.maxPolarAngle = Math.PI * .49;
    controls.listenToKeyEvents(renderer.domElement);
    renderer.domElement.tabIndex = 0;
    renderer.domElement.setAttribute("aria-label", "Interactive residence. Drag to orbit or use arrow keys to pan.");
    element.appendChild(renderer.domElement);
    scene.add(new THREE.HemisphereLight("#f5f5ff", "#6e5b45", 1.5));
    const sun = new THREE.DirectionalLight("#ffdfb6", 2);
    sun.position.set(28, 50, 32);
    scene.add(sun);
    let model: THREE.Object3D | undefined;
    let environment: THREE.DataTexture | undefined;
    let disposed = false;
    let failed = false;
    let animation = 0;
    const controller = new AbortController();

    function draw() {
      animation = 0;
      if (disposed || failed) return;
      try {
        renderer.render(scene, camera);
      } catch {
        fail();
      }
    }

    function schedule() {
      if (!animation && !disposed && !failed) animation = requestAnimationFrame(draw);
    }

    function fail() {
      if (!disposed) {
        failed = true;
        setStatus("failed");
      }
    }

    changeView.current = name => {
      const preset = views[name];
      camera.position.fromArray(preset.camera);
      controls.target.fromArray(preset.target);
      const roof = model?.getObjectByName("Benz_cutaway_roof");
      if (roof) roof.visible = name === "Exterior";
      controls.update();
      schedule();
    };
    changeView.current("Exterior");

    const resize = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (!width || !height) return;
      renderer.setPixelRatio(Math.min(devicePixelRatio, 1.4, Math.sqrt(1_500_000 / (width * height))));
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      schedule();
    });
    resize.observe(element);
    controls.addEventListener("change", schedule);
    renderer.domElement.addEventListener("webglcontextlost", fail);

    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    void fetch("/residence/residence.glb", { signal: controller.signal }).then(response => {
      if (!response.ok) throw new Error("Residence model unavailable");
      return response.arrayBuffer();
    }).then(buffer => loader.parseAsync(buffer, "/residence/")).then(gltf => {
      if (disposed || failed) { disposeModel(gltf.scene); return; }
      model = gltf.scene;
      scene.add(model);
      schedule();
      setStatus("ready");
    }).catch(fail);
    void fetch("/residence/daylight.hdr", { signal: controller.signal }).then(response => {
      if (!response.ok) throw new Error("Environment unavailable");
      return response.arrayBuffer();
    }).then(buffer => {
      if (disposed || failed) return;
      const parsed = new HDRLoader().parse(buffer);
      environment = new THREE.DataTexture(parsed.data, parsed.width, parsed.height, THREE.RGBAFormat, parsed.type);
      environment.colorSpace = parsed.colorSpace ?? THREE.LinearSRGBColorSpace;
      environment.flipY = parsed.flipY ?? true;
      environment.minFilter = THREE.LinearFilter;
      environment.magFilter = THREE.LinearFilter;
      environment.mapping = THREE.EquirectangularReflectionMapping;
      environment.needsUpdate = true;
      scene.environment = environment;
      schedule();
    }).catch(() => { /* The directional and hemisphere lights remain available. */ });

    return () => {
      disposed = true;
      controller.abort();
      cancelAnimationFrame(animation);
      resize.disconnect();
      controls.dispose();
      renderer.domElement.removeEventListener("webglcontextlost", fail);
      if (model) disposeModel(model);
      environment?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, []);

  return (
    <>
      <div className={styles.viewControls}>
        {(Object.keys(views) as (keyof typeof views)[]).map(name => (
          <button key={name} type="button" disabled={status !== "ready"} aria-pressed={view === name} onClick={() => {
            setView(name);
            changeView.current(name);
          }}>{name}</button>
        ))}
      </div>
      <div className={styles.modelViewport} ref={host} hidden={status === "failed"} />
      {status === "loading" && <p className={styles.modelStatus} role="status">Loading 3D model…</p>}
      {status === "failed" && <p className={styles.modelStatus} role="status">The 3D view is unavailable on this device. Close this window to return to the cinematic walkthrough.</p>}
    </>
  );
}


