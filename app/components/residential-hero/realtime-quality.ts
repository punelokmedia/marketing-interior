import * as THREE from "three";

// Software rasterizers cannot draw these scenes at an interactive rate.
const softwareRenderer = /swiftshader|llvmpipe|softpipe|software|basic render/i;
// Integrated and mobile GPUs that miss frame budgets with the full models and 2K textures.
const lowPowerGpu = /intel.*\bu?hd graphics\b|\bmali\b|powervr|adreno \(tm\) [3-5]\d\d\b/i;

// Present at runtime since r158, but missing from the r187 type declarations.
type ParallelProgram = THREE.WebGLProgram & { isReady(): boolean };

/**
 * Does the rest of a compiled scene's first-frame work in short idle slices: texture
 * uploads, and the link status and uniform readback that three.js defers to each
 * program's first draw. Done in one frame, that work blocked the main thread for over a
 * second on an integrated GPU. Call it after `compileAsync`. Resolves early when cancelled.
 */
export function warmUp(renderer: THREE.WebGLRenderer, scene: THREE.Object3D, cancelled: () => boolean, extra: THREE.Texture[] = []) {
  const textures = new Set(extra);
  scene.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) textures.add(value);
    }
  });
  const uploads = [...textures];
  const programs = [...(renderer.info.programs ?? [])] as ParallelProgram[];
  function step() {
    const texture = uploads.pop();
    if (texture) {
      renderer.initTexture(texture);
      return true;
    }
    // A program still compiling would block here, so only take finished ones. A released
    // program never reports ready, so drop it.
    const live = renderer.info.programs ?? [];
    const index = programs.findIndex(program => !live.includes(program) || program.isReady());
    if (index < 0) return false;
    const [program] = programs.splice(index, 1);
    if (live.includes(program)) program.getUniforms();
    return true;
  }
  return new Promise<void>(resolve => {
    function slice(deadline?: IdleDeadline) {
      const end = performance.now() + (deadline && !deadline.didTimeout ? Math.max(4, deadline.timeRemaining()) : 6);
      while (!cancelled() && step() && performance.now() < end);
      if (cancelled() || (!uploads.length && !programs.length)) resolve();
      else if (typeof requestIdleCallback === "function") requestIdleCallback(slice, { timeout: 120 });
      else setTimeout(slice, 16);
    }
    slice();
  });
}

/** Throws when no hardware-accelerated WebGL 2 context is available; callers fall back to stills. */
export function createRealtimeRenderer() {
  const device = navigator as Navigator & { deviceMemory?: number };
  // ?render=full|compact pins a tier for visual QA on any machine.
  const requested = new URLSearchParams(location.search).get("render");
  let compact = requested === "compact" || (requested !== "full" && (
    (device.deviceMemory ?? 8) <= 4 || (device.hardwareConcurrency || 8) <= 4 ||
    matchMedia("(pointer: coarse) and (max-width: 900px)").matches));
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: compact ? "low-power" : "high-performance",
    failIfMajorPerformanceCaveat: true,
  });
  const gl = renderer.getContext();
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const gpu = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  if (softwareRenderer.test(gpu)) {
    renderer.dispose();
    renderer.forceContextLoss();
    throw new Error("Software WebGL renderer");
  }
  if (requested !== "full" && lowPowerGpu.test(gpu)) compact = true;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;

  let width = 0;
  let height = 0;
  let scale = 1;
  let still = false;
  let lastFrame = 0;
  let slowFrames = 0;
  let fastFrames = 0;
  function synchronizeSize() {
    if (!width || !height) return;
    // While the view moves, a pixel budget and the measured frame rate set the resolution.
    // The frame drawn once it comes to rest stays on screen, so it gets a larger budget.
    // On a 1440 × 900 laptop screen the compact tier draws stills at full resolution.
    const budgets = compact ? { motion: 690_000, still: 2_100_000 } : { motion: 2_250_000, still: 4_200_000 };
    const budget = still ? budgets.still : budgets.motion;
    const fit = Math.min(devicePixelRatio, compact ? 1.2 : 1.65, Math.sqrt(budget / (width * height)));
    const ratio = still ? fit : Math.max(.5, fit * scale);
    if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
    renderer.setSize(width, height);
    renderer.domElement.dataset.pixelRatio = ratio.toFixed(2);
  }

  return {
    renderer,
    compact,
    shadowSize: compact ? 1024 : 2048,
    resize(nextWidth: number, nextHeight: number) {
      width = nextWidth;
      height = nextHeight;
      synchronizeSize();
    },
    /**
     * Selects the resolution for the frame about to render: the still budget for a frame
     * drawn after the view has come to rest, otherwise the motion budget. Call it just
     * before rendering, because resizing clears the canvas.
     */
    frame(stillFrame: boolean) {
      if (stillFrame === still) return;
      still = stillFrame;
      synchronizeSize();
    },
    sampleFrame(timestamp: number, submitTime: number) {
      const delta = timestamp - lastFrame;
      lastFrame = timestamp;
      // A scroll pause, asset upload, or scene cut isn't sustained frame pressure.
      if (delta > 115 || delta <= 0) {
        slowFrames = fastFrames = 0;
        return;
      }
      const slow = delta > 30 || submitTime > 23;
      slowFrames = slow ? slowFrames + 1 : Math.max(0, slowFrames - 1);
      fastFrames = delta < 20 && submitTime < 12 ? fastFrames + 1 : 0;
      if (slowFrames >= 5 && scale > .66) {
        scale = Math.max(.66, scale - .11);
      } else if (fastFrames >= 38 && scale < 1) {
        scale = Math.min(1, scale + .07);
      } else {
        return;
      }
      slowFrames = fastFrames = 0;
      synchronizeSize();
    },
  };
}
