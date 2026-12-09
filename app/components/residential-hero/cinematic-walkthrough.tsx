"use client";

import { useEffect, useRef, useState } from "react";
import type { MotionValue } from "framer-motion";
import * as THREE from "three";
import { isNeighborhoodMesh, lightResidence, loadResidenceAsset, yieldToMain, type ResidenceAsset, type ResidenceFolder } from "./residence-assets";
import { createRealtimeRenderer, warmUp } from "./realtime-quality";
import { arrival, chapterAt, ease, sampleCamera } from "./walkthrough-path";
import CinematicSequence from "./cinematic-sequence";
import styles from "./hero.module.css";

type View = {
  environment: THREE.Texture;
  scene: THREE.Scene;
  exposure: number;
  sun: THREE.DirectionalLight;
  foliage: ResidenceAsset["foliage"];
  dispose: () => void;
};

const exteriorOpenings = [
  [-.97, -6.36, .405, .97, -6.15, 2.62],
  [-.88, -5.68, .40, .88, -5.15, 2.70],
  [-1.04, -2.45, .385, 1.04, 1.5, 2.88],
  [-1.04, 1.43, .385, 1.04, 3.04, 31.56],
];
const interiorOpenings = [[-.99, 1.68, 29.065, .9, 2.64, 31.28]];

// The source hero has solid placeholder core meshes. Reserve the lift and
// its doorways in both the color pass and the directional-light depth pass.
function reserveOpenings(model: THREE.Object3D, openings: number[][]) {
  const vec = (x: number, y: number, z: number) => new THREE.Vector3(x, z, -y);
  const bounds = openings.map(([x0, y0, z0, x1, y1, z1]) =>
    new THREE.Box3(vec(x0, y1, z0), vec(x1, y0, z1)));
  const materials = new Set<THREE.Material>();
  model.updateMatrixWorld(true);
  const boundsOfMesh = new THREE.Box3();
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  model.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    boundsOfMesh.setFromObject(object);
    if (!bounds.some(opening => opening.intersectsBox(boundsOfMesh))) return;
    object.customDepthMaterial = depth;
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material);
  });
  materials.add(depth);
  for (const material of materials) {
    const compile = material.onBeforeCompile.bind(material);
    const key = material.customProgramCacheKey();
    material.customProgramCacheKey = () => `${key}-walkthrough-${bounds.length}`;
    material.onBeforeCompile = (shader, renderer) => {
      compile(shader, renderer);
      shader.uniforms.journeyMin = { value: bounds.map(box => box.min) };
      shader.uniforms.journeyMax = { value: bounds.map(box => box.max) };
      shader.vertexShader = shader.vertexShader.replace("void main() {", "varying vec3 journeyWorld;\nvoid main() {")
        .replace("#include <project_vertex>", `
          vec4 journeyPoint = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            journeyPoint = instanceMatrix * journeyPoint;
          #endif
          journeyWorld = (modelMatrix * journeyPoint).xyz;
          #include <project_vertex>
        `);
      shader.fragmentShader = shader.fragmentShader.replace("void main() {", `
        varying vec3 journeyWorld;
        uniform vec3 journeyMin[${bounds.length}];
        uniform vec3 journeyMax[${bounds.length}];
        void main() {
          for (int i = 0; i < ${bounds.length}; ++i) {
            if (all(greaterThan(journeyWorld, journeyMin[i])) &&
                all(lessThan(journeyWorld, journeyMax[i]))) discard;
          }
      `);
    };
  }
  return depth;
}

function createLift() {
  const cabin = new THREE.Group();
  const shell = new THREE.MeshStandardMaterial({ color: "#26211e", roughness: .84 });
  const timber = new THREE.MeshStandardMaterial({ color: "#63412c", roughness: .57 });
  const brass = new THREE.MeshStandardMaterial({ color: "#9a7951", metalness: .64, roughness: .47 });
  const floor = new THREE.MeshStandardMaterial({ color: "#b1a48d", roughness: .43 });
  const diffuser = new THREE.MeshStandardMaterial({ color: "#ffead6", emissive: "#ffe3be", emissiveIntensity: 1.7 });
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  function panel(material: THREE.Material, x: number, y: number, h: number, w: number, d: number, height: number) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, h, -y);
    mesh.scale.set(w, height, d);
    cabin.add(mesh);
    return mesh;
  }
  panel(floor, -.02, 2.23, -.034, 1.98, 1.58, .068);
  panel(shell, -.02, 2.23, 2.48, 1.98, 1.58, .09);
  panel(timber, -.97, 2.23, 1.23, .07, 1.58, 2.5);
  panel(timber, -.02, 3.00, 1.23, 1.98, .058, 2.5);
  panel(brass, -.91, 2.23, .87, .042, 1.2, .04);
  panel(brass, -.02, 2.95, .87, 1.62, .038, .04);
  for (let i = 0; i < 16; i++) {
    panel(shell, -.927, 1.52 + .092 * i, 1.7, .015, .008, 1.48);
    panel(shell, -.895 + .119 * i, 2.965, 1.7, .009, .013, 1.48);
  }
  panel(diffuser, -.05, 2.24, 2.426, .67, .65, .019);
  for (const x of [-.76, .73]) panel(brass, x, 1.48, 1.22, .47, .075, 2.44);
  for (const y of [1.59, 2.89]) panel(brass, .94, y, 1.22, .076, .26, 2.44);
  panel(brass, -.02, 1.48, 2.32, 1.12, .08, .24);
  panel(brass, .94, 2.23, 2.32, .08, 1.12, .24);
  const front = [-1, 1].map(sign => panel(brass, .258 * sign, 1.50, 1.1, .518, .045, 2.21));
  const side = [-1, 1].map(sign => panel(brass, .938, 2.24 + .26 * sign, 1.1, .047, .524, 2.21));
  // A diffuser-sized source: bright enough for the cabin without clipping on the brass doors.
  const lampIntensity = 7.5;
  const lamp = new THREE.PointLight("#ffe2bd", lampIntensity, 5, 2);
  lamp.position.set(-.025, 2.33, -2.25);
  cabin.add(lamp);
  let shown = true;
  const displayCanvas = document.createElement("canvas");
  displayCanvas.width = 96;
  displayCanvas.height = 72;
  const display = displayCanvas.getContext("2d");
  const displayTexture = new THREE.CanvasTexture(displayCanvas);
  displayTexture.colorSpace = THREE.SRGBColorSpace;
  const displayMaterial = new THREE.MeshBasicMaterial({ map: displayTexture });
  const displayGeometry = new THREE.PlaneGeometry(.13, .0975);
  const displayMesh = new THREE.Mesh(displayGeometry, displayMaterial);
  displayMesh.position.set(.895, 1.88, -1.612);
  displayMesh.rotation.y = -Math.PI / 2;
  cabin.add(displayMesh);
  let shownFloor = -1;
  return {
    cabin,
    // The lamp stays in the scene at zero intensity while the cabin is hidden. Removing
    // a light changes every material's shader, which would recompile the apartment.
    show(visible: boolean) {
      if (visible === shown) return;
      shown = visible;
      for (const child of cabin.children) if (child !== lamp) child.visible = visible;
      lamp.intensity = visible ? lampIntensity : 0;
    },
    setEnvironment(environment: THREE.Texture) {
      for (const material of [shell, timber, brass, floor]) {
        material.envMap = environment;
        material.envMapIntensity = .23;
      }
    },
    seek(progress: number, eye: number) {
      const up = progress >= arrival.landing;
      cabin.position.y = eye - 1.6;
      const floor = Math.round(10 * THREE.MathUtils.clamp(
        (cabin.position.y - arrival.lower) / (arrival.upper - arrival.lower), 0, 1));
      if (display && floor !== shownFloor) {
        shownFloor = floor;
        display.fillStyle = "#241b17";
        display.fillRect(0, 0, 96, 72);
        display.fillStyle = "#ffdda8";
        display.font = "500 42px monospace";
        display.textAlign = "center";
        display.textBaseline = "middle";
        display.fillText(floor ? String(floor).padStart(2, "0") : "G", 48, 37);
        displayTexture.needsUpdate = true;
      }
      const entrance = 1 - ease(arrival.boarding, arrival.departure, progress);
      const exit = up ? ease(arrival.landing, arrival.exit, progress) : 0;
      front.forEach((leaf, i) => { leaf.position.x = (i ? 1 : -1) * (.258 + .53 * entrance); });
      side.forEach((leaf, i) => { leaf.position.z = -(2.24 + (i ? 1 : -1) * (.26 + .54 * exit)); });
    },
    dispose() {
      geometry.dispose();
      displayGeometry.dispose();
      displayTexture.dispose();
      displayMaterial.dispose();
      for (const material of [shell, timber, brass, floor, diffuser]) material.dispose();
      cabin.removeFromParent();
    },
  };
}

export default function CinematicWalkthrough({ progress, paused }: { progress: MotionValue<number>; paused: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const pause = useRef<((value: boolean) => void) | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");

  useEffect(() => {
    const container = host.current;
    if (!container) return;
    const element: HTMLDivElement = container;
    let quality: ReturnType<typeof createRealtimeRenderer>;
    try {
      quality = createRealtimeRenderer();
    } catch {
      const timer = requestAnimationFrame(() => setStatus("failed"));
      return () => cancelAnimationFrame(timer);
    }
    const { renderer, compact } = quality;
    element.dataset.renderQuality = compact ? "compact" : "full";
    element.appendChild(renderer.domElement);
    const camera = new THREE.PerspectiveCamera(47, 1, .075, 240);
    const radians = THREE.MathUtils.degToRad;
    const target = new THREE.Vector3();
    const lift = createLift();
    const shaft = new THREE.Scene();
    const neighborhood = new THREE.Group();
    const controller = new AbortController();
    let outside: View | undefined;
    let inside: View | undefined;
    let apartmentRequested = false;
    let previous: THREE.Scene | undefined;
    let pending = 0;
    let disposed = false;
    let failed = false;
    let drew = false;
    let visible = false;
    let suspended = false;
    let started = false;
    let idle = 0;
    let rest = 0;
    let stillPending = false;
    let submitTime = 0;
    const anisotropy = Math.min(compact ? 2 : 8, renderer.capabilities.getMaxAnisotropy());

    function fail() {
      if (disposed || failed) return;
      failed = true;
      controller.abort();
      setStatus("failed");
    }

    async function load(folder: ResidenceFolder) {
      const asset = await loadResidenceAsset(folder, compact, anisotropy, controller.signal);
      if (disposed || failed) { asset.dispose(); return; }

      const { model, lighting } = asset;
      const exterior = folder === "exterior";
      const depth = reserveOpenings(model, exterior ? exteriorOpenings : interiorOpenings);
      const scene = new THREE.Scene();
      scene.add(model);
      const sun = new THREE.DirectionalLight();
      sun.castShadow = true;
      sun.shadow.mapSize.setScalar(quality.shadowSize);
      sun.shadow.radius = compact ? 1.35 : 2.5;
      sun.shadow.autoUpdate = false;
      sun.shadow.needsUpdate = true;
      const exposure = lightResidence(scene, sun, asset, folder);
      scene.add(sun, sun.target);
      const view = {
        scene, sun, exposure,
        foliage: asset.foliage,
        environment: lighting.environment,
        dispose() { asset.dispose(); depth.dispose(); sun.shadow.dispose(); },
      };
      if (exterior) {
        lift.setEnvironment(view.environment);
        model.updateMatrixWorld(true);
        model.traverse(object => {
          if (!(object instanceof THREE.Mesh) || !isNeighborhoodMesh(object)) return;
          const copy = object.clone(false);
          copy.matrixAutoUpdate = false;
          copy.matrix.copy(object.matrixWorld);
          copy.castShadow = false;
          copy.receiveShadow = false;
          neighborhood.add(copy);
        });
      } else {
        scene.add(neighborhood);
      }
      // Until the scene is ready the poster stays up, or the lift waits with its doors shut.
      await yieldToMain();
      if (disposed || failed) { view.dispose(); return; }
      await precompile(scene);
      if (!disposed && !failed) await warmUp(renderer, scene, () => disposed || failed, [lighting.bounce, lighting.occlusion, asset.sky]);
      if (disposed || failed) { view.dispose(); return; }
      if (exterior) {
        outside = view;
        void precompile(shaft);
      } else {
        inside = view;
      }
      schedule();
    }

    // Shaders compile on the driver's worker threads instead of stalling the first frame
    // that shows a scene. The cabin and its lamp appear in every frame of each scene, so
    // they take part in the compile with the same light setup as those frames.
    function precompile(scene: THREE.Scene) {
      const holder = lift.cabin.parent;
      scene.add(lift.cabin);
      const ready = renderer.compileAsync(scene, camera);
      if (holder) holder.add(lift.cabin);
      else lift.cabin.removeFromParent();
      return ready;
    }

    function requestApartment() {
      if (apartmentRequested || disposed || failed || suspended || !visible || document.hidden) return;
      apartmentRequested = true;
      void load("interior").catch(fail);
    }

    function draw(timestamp: number) {
      pending = 0;
      if (disposed || failed || suspended || !visible || document.hidden || !outside) return;
      const still = stillPending;
      stillPending = false;
      if (!still) quality.sampleFrame(timestamp, submitTime);
      const requested = progress.get();
      if (requested >= .055) requestApartment();
      // If a fast scroll outruns the apartment download, hold with both doors shut.
      const p = inside ? requested : Math.min(requested, arrival.departure);
      const [x, y, z, bearing, inclination] = sampleCamera(p);
      const view = p < arrival.departure ? outside : p >= arrival.landing ? inside : undefined;
      const scene = view?.scene ?? shaft;
      try {
        if (previous !== scene) {
          scene.add(lift.cabin);
          renderer.shadowMap.needsUpdate = view?.sun.shadow.needsUpdate ?? false;
          previous = scene;
        }
        const cabinShown = p < .449;
        lift.show(cabinShown);
        if (cabinShown) lift.seek(p, p < arrival.departure ? arrival.lower + 1.6 : z);
        renderer.toneMappingExposure = THREE.MathUtils.lerp(outside.exposure, inside?.exposure ?? outside.exposure, ease(arrival.departure, arrival.landing, p));
        camera.position.set(x, z, -y);
        const yaw = radians(bearing), pitch = radians(inclination);
        target.copy(camera.position).add(new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)));
        camera.lookAt(target);
        view?.foliage.update(camera.position);
        quality.frame(still);
        const startedAt = performance.now();
        renderer.render(scene, camera);
        submitTime = performance.now() - startedAt;
        element.dataset.journeyProgress = p.toFixed(5);
        element.dataset.journeyChapter = String(chapterAt(p));
        if (!drew) firstFrameDrawn();
      } catch { fail(); }
      // Once scrolling pauses, redraw the resting view at the still resolution.
      window.clearTimeout(rest);
      if (!still) rest = window.setTimeout(() => { stillPending = true; schedule(); }, 220);
    }

    function firstFrameDrawn() {
      drew = true;
      setStatus("ready");
      const connection = (navigator as Navigator & { connection?: { effectiveType?: string } }).connection;
      if (!compact && (!connection?.effectiveType || connection.effectiveType === "4g") && "requestIdleCallback" in window) {
        idle = window.requestIdleCallback(requestApartment, { timeout: 3500 });
      }
    }

    function schedule() {
      if (!pending && !disposed && !failed && visible && !suspended && !document.hidden) pending = requestAnimationFrame(draw);
    }
    const resize = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (!width || !height) return;
      quality.resize(width, height);
      camera.aspect = width / height;
      // Keep the horizontal view usable on a portrait device without animating the lens.
      camera.fov = camera.aspect < .95 ? 57 : 47;
      camera.updateProjectionMatrix();
      schedule();
    });
    resize.observe(element);
    const visibility = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible && !started) {
        started = true;
        void load("exterior").catch(fail);
      }
      schedule();
    });
    visibility.observe(element);
    pause.current = value => { suspended = value; schedule(); };
    document.addEventListener("visibilitychange", schedule);
    const unsubscribe = progress.on("change", schedule);
    renderer.domElement.addEventListener("webglcontextlost", fail);
    return () => {
      disposed = true;
      controller.abort();
      unsubscribe();
      pause.current = null;
      resize.disconnect();
      visibility.disconnect();
      document.removeEventListener("visibilitychange", schedule);
      if (idle) window.cancelIdleCallback(idle);
      window.clearTimeout(rest);
      cancelAnimationFrame(pending);
      renderer.domElement.removeEventListener("webglcontextlost", fail);
      lift.dispose();
      neighborhood.clear();
      outside?.dispose();
      inside?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, [progress]);

  useEffect(() => { pause.current?.(paused); }, [paused]);

  return <>{status === "failed" && <CinematicSequence progress={progress} />}
    {status !== "failed" && <div ref={host} className={styles.canvas} data-ready={status === "ready"} aria-hidden="true" />}</>;
}
