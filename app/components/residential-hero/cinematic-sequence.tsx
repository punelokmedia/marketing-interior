"use client";

import { useEffect, useRef } from "react";
import type { MotionValue } from "framer-motion";
import styles from "./hero.module.css";

/**
 * Scroll-driven Cycles image sequence (Phase 10 hybrid renderer).
 *
 * Frames come from /residence/journey/manifest.json (rendered from the
 * authored Blender camera journey). The manifest identifies each frame.
 * Incomplete or sparse renders fall back to the published stills.
 * If no manifest is available the legacy 12-still set is used instead.
 *
 * - smooth: the shown position eases toward the scroll position (forward and back)
 * - progressive: loads the frames around the current position, biased toward
 *   scroll direction
 * - responsive: small (720 px) or large (<=1600 px) tier by canvas pixel width
 * - memory: decoded ImageBitmaps are capped per tier, farthest frames are
 *   closed first, requests for evicted frames are aborted, everything is
 *   released when the hero leaves the viewport or the tab is hidden
 */

type Frame = { url: (tier: Tier) => string; at: number; isPlan?: boolean };
type Tier = "small" | "large";
type Manifest = {
  frameStart: number;
  frameEnd: number;
  frames: { id: string; frame: number }[];
};

const JOURNEY = "/residence/journey";
const LEGACY_KEYS = [0, .14, .28, .46, .52, .56, .62, .72, .78, .85, .92, 1];
const legacy: Frame[] = LEGACY_KEYS.map((at, index) => ({
  at,
  isPlan: index >= 4 && index <= 7,
  url: tier => `/residence/cinematic-v2/${tier}/${String(index).padStart(2, "0")}.webp`,
}));

const BUDGET: Record<Tier, number> = { small: 24, large: 12 };
const CONCURRENCY = 4;
const EASE_MS = 110;

let manifestPromise: Promise<Frame[]> | undefined;
function loadFrames(): Promise<Frame[]> {
  manifestPromise ??= fetch(`${JOURNEY}/manifest.json`)
    .then(response => (response.ok ? response.json() as Promise<Manifest> : Promise.reject()))
    .then(({ frameStart, frameEnd, frames }) => {
      const span = frameEnd - frameStart;
      if (!(span > 0) || frames?.[0]?.frame !== frameStart || frames.at(-1)?.frame !== frameEnd ||
          frames.some(({ id, frame }, index) =>
            !Number.isInteger(frame) || id !== String(frame).padStart(4, "0") ||
            (index > 0 && (frame <= frames[index - 1].frame || frame - frames[index - 1].frame > 4)))) {
        throw new Error("Incomplete camera journey");
      }
      return frames.map(({ id, frame }) => ({
        at: (frame - frameStart) / span,
        url: (tier: Tier) => `${JOURNEY}/${tier}/${id}.webp`,
      }));
    })
    .catch(() => legacy);
  return manifestPromise;
}

/** Fractional index into `frames` for journey progress `p`. */
function indexAt(frames: Frame[], p: number) {
  if (p <= frames[0].at) return 0;
  const last = frames.length - 1;
  if (p >= frames[last].at) return last;
  let lo = 0, hi = last;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (frames[mid].at <= p) lo = mid; else hi = mid;
  }
  return lo + (p - frames[lo].at) / (frames[hi].at - frames[lo].at);
}

export default function CinematicSequence({ progress }: { progress: MotionValue<number> }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext("2d", { alpha: false });
    if (!canvas || !context) return;
    const surface = canvas;
    const painter = context;
    painter.imageSmoothingQuality = "high";

    let frames: Frame[] = [];
    const images = new Map<number, ImageBitmap>();
    const requests = new Map<number, AbortController>();
    const failed = new Set<number>();
    let tier: Tier | "" = "";
    let target = 0;       // fractional index the scroll asks for
    let shown = 0;        // fractional index currently painted (eases toward target)
    let direction = 1;
    let visible = true;
    let disposed = false;
    let animation = 0;
    let last = 0;
    let painted = -1;

    function nearestLoaded(index: number) {
      if (images.has(index)) return index;
      if (images.has(index - 1)) return index - 1;
      if (images.has(index + 1)) return index + 1;
      return -1;
    }

    function drawFrame(bitmap: ImageBitmap, isPlan?: boolean) {
      const fit = isPlan ? Math.min : Math.max;
      const scale = fit(surface.width / bitmap.width, surface.height / bitmap.height);
      const width = bitmap.width * scale;
      const height = bitmap.height * scale;
      const x = (surface.width - width) / 2;
      const y = (surface.height - height) / 2;
      // Extend the neutral backdrop around the complete plan.
      if (isPlan && y > 0) {
        painter.drawImage(bitmap, 0, 0, bitmap.width, 1, 0, 0, surface.width, y + 1);
        painter.drawImage(bitmap, 0, bitmap.height - 1, bitmap.width, 1,
          0, y + height - 1, surface.width, y + 1);
      }
      if (isPlan && x > 0) {
        painter.drawImage(bitmap, 0, 0, 1, bitmap.height, 0, 0, x + 1, surface.height);
        painter.drawImage(bitmap, bitmap.width - 1, 0, 1, bitmap.height,
          x + width - 1, 0, x + 1, surface.height);
      }
      painter.drawImage(bitmap, x, y, width, height);
    }

    function paint() {
      if (!frames.length) return;
      const index = nearestLoaded(Math.round(shown));
      const bitmap = images.get(index);
      if (!bitmap || index === painted) return;
      drawFrame(bitmap, frames[index].isPlan);
      painted = index;
      surface.dataset.ready = "true";
      surface.dataset.frame = shown.toFixed(2);
    }

    function tick(now: number) {
      animation = 0;
      const dt = last ? Math.min(now - last, 64) : 16;
      last = now;
      const gap = target - shown;
      shown = Math.abs(gap) < 0.002 ? target : shown + gap * (1 - Math.exp(-dt / EASE_MS));
      paint();
      if (shown !== target) schedule(); else last = 0;
    }

    function schedule() {
      if (!animation && visible && !document.hidden) animation = requestAnimationFrame(tick);
    }

    function wanted() {
      const center = Math.round(target);
      const count = frames.length;
      const order: number[] = [Math.floor(target), Math.ceil(target)];
      const ahead = tier === "small" ? 8 : 5;
      for (let d = 1; d <= ahead; d++) {
        order.push(center + d * direction);
        if (d <= 4) order.push(center - d * direction);
      }
      const unique = [...new Set(order.filter(i => i >= 0 && i < count))];
      return unique.slice(0, BUDGET[tier || "small"]);
    }

    function load() {
      if (!tier || !frames.length || !visible || document.hidden) return;
      const keep = wanted();
      const keepSet = new Set(keep);
      for (const [index, bitmap] of images) {
        if (!keepSet.has(index)) { bitmap.close(); images.delete(index); }
      }
      for (const [index, controller] of requests) {
        if (!keepSet.has(index)) { controller.abort(); requests.delete(index); }
      }
      const current = tier;
      for (const index of keep) {
        if (requests.size >= CONCURRENCY) break;
        if (images.has(index) || requests.has(index) || failed.has(index)) continue;
        const controller = new AbortController();
        requests.set(index, controller);
        const near = Math.abs(index - target) < 2;
        void fetch(frames[index].url(current), { signal: controller.signal, priority: near ? "high" : "low" })
          .then(response => (response.ok ? response.blob() : Promise.reject(new Error("frame"))))
          .then(blob => createImageBitmap(blob))
          .then(bitmap => {
            if (controller.signal.aborted || current !== tier) { bitmap.close(); return; }
            images.set(index, bitmap);
            schedule();
          })
          .catch(() => { if (!controller.signal.aborted) failed.add(index); })
          .finally(() => {
            if (requests.get(index) !== controller) return;
            requests.delete(index);
            load();
          });
      }
    }

    function release() {
      for (const controller of requests.values()) controller.abort();
      for (const bitmap of images.values()) bitmap.close();
      requests.clear();
      images.clear();
      failed.clear();
      painted = -1;
    }

    function resize() {
      const { clientWidth: width, clientHeight: height } = surface;
      if (!width || !height) return;
      const ratio = Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(2_400_000 / (width * height)));
      const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
      const next: Tier = width * ratio < 900 || saveData ? "small" : "large";
      if (tier !== next) { release(); tier = next; }
      const w = Math.round(width * ratio), h = Math.round(height * ratio);
      if (surface.width !== w || surface.height !== h) {
        surface.width = w;
        surface.height = h;
        painted = -1;
        delete surface.dataset.ready;
      }
      schedule();
      load();
    }

    function setProgress(value: number) {
      if (!frames.length) return;
      const next = indexAt(frames, value);
      if (Math.abs(next - target) > 1e-4) direction = next > target ? 1 : -1;
      target = next;
      schedule();
      load();
    }

    const observer = new ResizeObserver(resize);
    const intersection = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (!visible) release();
      else { schedule(); load(); }
    }, { rootMargin: "200px" });
    const onVisibility = () => { if (document.hidden) release(); else { schedule(); load(); } };
    const unsubscribe = progress.on("change", setProgress);

    void loadFrames().then(list => {
      if (disposed) return;
      frames = list;
      target = shown = indexAt(frames, progress.get());
      observer.observe(surface);
      intersection.observe(surface);
      document.addEventListener("visibilitychange", onVisibility);
      resize();
    });

    return () => {
      disposed = true;
      unsubscribe();
      observer.disconnect();
      intersection.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      cancelAnimationFrame(animation);
      release();
    };
  }, [progress]);

  return <canvas ref={ref} className={styles.canvas} aria-hidden="true" />;
}
