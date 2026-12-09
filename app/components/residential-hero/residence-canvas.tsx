"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { lightResidence, loadResidenceAsset, type ResidenceAsset } from "./residence-assets";
import { createRealtimeRenderer, warmUp } from "./realtime-quality";
import styles from "./hero.module.css";

const views = {
  Exterior: { folder: "exterior", camera: [37.5, 13, 53.4], target: [0, 15.8, 0] },
  Apartment: { folder: "interior", camera: [12.3, 49.6, 14.9], target: [5.75, 29.35, .55] },
} as const;
type ViewName = keyof typeof views;

export default function ResidenceCanvas() {
  const host = useRef<HTMLDivElement>(null);
  const changeView = useRef<(name: ViewName) => void>(() => {});
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [view, setView] = useState<ViewName>("Exterior");

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    let quality: ReturnType<typeof createRealtimeRenderer>;
    try {
      quality = createRealtimeRenderer();
    } catch {
      const timer = requestAnimationFrame(() => setStatus("failed"));
      return () => cancelAnimationFrame(timer);
    }

    const { renderer, compact } = quality;
    element.dataset.renderQuality = compact ? "compact" : "full";
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(43, 1, .08, 380);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.minDistance = 2;
    controls.maxDistance = 130;
    controls.maxPolarAngle = Math.PI * .49;
    controls.listenToKeyEvents(renderer.domElement);
    renderer.domElement.tabIndex = 0;
    renderer.domElement.setAttribute("aria-label", "Interactive residence. Drag to orbit or use arrow keys to pan.");
    element.appendChild(renderer.domElement);
    const sun = new THREE.DirectionalLight();
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(quality.shadowSize);
    sun.shadow.radius = compact ? 1.35 : 2.5;
    scene.add(sun, sun.target);
    let asset: ResidenceAsset | undefined;
    let submitTime = 0;
    let disposed = false;
    let failed = false;
    let loading = false;
    let animation = 0;
    let rest = 0;
    let stillPending = false;
    const controller = new AbortController();

    function draw(timestamp: number) {
      animation = 0;
      if (disposed || failed || !asset || document.hidden) return;
      const still = stillPending;
      stillPending = false;
      if (!still) quality.sampleFrame(timestamp, submitTime);
      try {
        asset.foliage.update(camera.position);
        quality.frame(still);
        const startedAt = performance.now();
        renderer.render(scene, camera);
        submitTime = performance.now() - startedAt;
      } catch {
        fail();
      }
      // Once the orbit stops, redraw the resting view at the still resolution.
      window.clearTimeout(rest);
      if (!still) rest = window.setTimeout(() => { stillPending = true; schedule(); }, 220);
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

    function releaseView() {
      scene.environment = null;
      scene.background = null;
      if (asset) {
        scene.remove(asset.model);
        asset.dispose();
        asset = undefined;
      }
    }

    function focusView(name: ViewName) {
      const preset = views[name];
      camera.position.fromArray(preset.camera);
      controls.target.fromArray(preset.target);
      controls.maxDistance = name === "Exterior" ? 130 : 36;
      renderer.shadowMap.needsUpdate = true;
      controls.update();
    }

    const resize = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (!width || !height) return;
      quality.resize(width, height);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      schedule();
    });
    resize.observe(element);
    controls.addEventListener("change", schedule);
    document.addEventListener("visibilitychange", schedule);
    renderer.domElement.addEventListener("webglcontextlost", fail);

    const anisotropy = Math.min(compact ? 2 : 8, renderer.capabilities.getMaxAnisotropy());
    async function loadView(name: ViewName) {
      if (loading || disposed || failed) return;
      loading = true;
      setStatus("loading");
      releaseView();
      const { folder } = views[name];
      try {
        const next = await loadResidenceAsset(folder, compact, anisotropy, controller.signal);
        if (disposed || failed) { next.dispose(); return; }
        if (name === "Apartment") {
          next.model.traverse(object => {
            const label = object.name.replaceAll("_", " ");
            if (/^(living stepped ceiling|kitchen and dining ceiling|master false ceiling|wet-room ceiling|entry gallery ceiling|private hall ceiling|ceiling carrier synchronized)/i.test(label)) {
              object.visible = false;
            }
          });
        }
        scene.add(next.model);
        renderer.toneMappingExposure = lightResidence(scene, sun, next, folder);
        // Shaders compile on the driver's worker threads and textures upload in idle
        // slices, so the dialog stays responsive. The view is drawn once they are ready.
        await renderer.compileAsync(scene, camera);
        if (!disposed && !failed) await warmUp(renderer, scene, () => disposed || failed, [next.lighting.bounce, next.lighting.occlusion, next.sky]);
        if (disposed || failed) { scene.remove(next.model); next.dispose(); return; }
        asset = next;
        focusView(name);
        cancelAnimationFrame(animation);
        draw(performance.now());
        if (!failed) {
          setView(name);
          setStatus("ready");
        }
      } catch {
        releaseView();
        fail();
      } finally {
        loading = false;
      }
    }
    changeView.current = name => { void loadView(name); };
    void loadView("Exterior");

    return () => {
      disposed = true;
      controller.abort();
      cancelAnimationFrame(animation);
      window.clearTimeout(rest);
      resize.disconnect();
      controls.dispose();
      document.removeEventListener("visibilitychange", schedule);
      renderer.domElement.removeEventListener("webglcontextlost", fail);
      releaseView();
      sun.shadow.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, []);

  return (
    <>
      <div className={styles.viewControls}>
        {(Object.keys(views) as ViewName[]).map(name => (
          <button key={name} type="button" disabled={status !== "ready"} aria-pressed={view === name} onClick={() => {
            if (view !== name) changeView.current(name);
          }}>{name}</button>
        ))}
      </div>
      <div className={styles.modelViewport} ref={host} hidden={status === "failed"} />
      {status === "loading" && <p className={styles.modelStatus} role="status">Loading 3D model…</p>}
      {status === "failed" && <p className={styles.modelStatus} role="status">The 3D view is unavailable on this device. Close this window to return to the cinematic walkthrough.</p>}
    </>
  );
}


