"use client";

import { useEffect, useRef } from "react";
import type { MotionValue } from "framer-motion";
import styles from "./hero.module.css";

/**
 * Scroll-driven Cycles image sequence (Phase 10 hybrid renderer).
 *
 * Frames come from /residence/journey/manifest.json (rendered from the
 * approved Blender camera journey). Each frame carries its journey position
 * `at` (0-1), so a partially rendered sequence still plays correctly.
 * If no manifest is available the legacy 12-still set is used instead.
 *
 * - smooth: the shown position eases toward the scroll position (forward and back)
 * - progressive: a sparse skeleton across the whole journey loads first, then
 *   the frames around the current position, biased toward scroll direction
 * - responsive: small (720 px) or large (<=1600 px) tier by canvas pixel width
 * - memory: decoded ImageBitmaps are capped per tier, farthest frames are
 *   closed first, requests for evicted frames are aborted, everything is
 *   released when the hero leaves the viewport or the tab is hidden
 */

type Frame = { url: (tier: Tier) => string; at: number };
type Tier = "small" | "large";
type Manifest = { frames: { id: string; at: number }[] };

const JOURNEY = "/residence/journey";
const LEGACY_KEYS = [0, .11, .22, .34, .40, .48, .56, .64, .70, .80, .90, 1];
const legacy: Frame[] = LEGACY_KEYS.map((at, index) => ({
  at,
  url: tier => `/residence/cinematic-v1/${tier}/${String(index).padStart(2, "0")}.webp`,
}));

const BUDGET: Record<Tier, number> = { small: 48, large: 30 };
const CONCURRENCY = 4;
const EASE_MS = 110;

let manifestPromise: Promise<Frame[]> | undefined;
function loadFrames(): Promise<Frame[]> {
  manifestPromise ??= fetch(`${JOURNEY}/manifest.json`, { cache: "force-cache" })
    .then(response => (response.ok ? response.json() as Promise<Manifest> : Promise.reject()))
    .then(({ frames }) => {
      if (!frames?.length) throw new Error("empty");
      return frames.map(({ id, at }) => ({ at, url: (tier: Tier) => `${JOURNEY}/${tier}/${id}.webp` }));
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
    let painted = "";

    function nearestLoaded(index: number) {
      if (images.has(index)) return index;
      for (let d = 1; d < frames.length; d++) {
        if (images.has(index - d)) return index - d;
        if (images.has(index + d)) return index + d;
      }
      return -1;
    }

    function cover(bitmap: ImageBitmap, alpha: number) {
      const scale = Math.max(surface.width / bitmap.width, surface.height / bitmap.height);
      const width = bitmap.width * scale;
      const height = bitmap.height * scale;
      painter.globalAlpha = alpha;
      painter.drawImage(bitmap, (surface.width - width) / 2, (surface.height - height) / 2, width, height);
    }

    function paint() {
      if (!frames.length) return;
      const low = Math.floor(shown);
      const high = Math.min(low + 1, frames.length - 1);
      const mix = shown - low;
      let key: string;
      if (images.has(low) && images.has(high)) {
        key = `${low}:${high}:${mix.toFixed(3)}`;
        if (key === painted) return;
        cover(images.get(low)!, 1);
        if (high !== low && mix > 0.002) cover(images.get(high)!, mix);
      } else {
        const index = nearestLoaded(Math.round(shown));
        if (index < 0) return;
        key = `n${index}`;
        if (key === painted) return;
        cover(images.get(index)!, 1);
      }
      painter.globalAlpha = 1;
      painted = key;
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
      const ahead = tier === "small" ? 16 : 12;
      for (let d = 1; d <= ahead; d++) {
        order.push(center + d * direction);
        if (d <= 4) order.push(center - d * direction);
      }
      // sparse skeleton over the whole journey so fast scrubbing always has a nearby frame
      const stride = Math.max(1, Math.ceil(count / 12));
      const skeleton: number[] = [];
      for (let i = 0; i < count; i += stride) skeleton.push(i);
      skeleton.push(count - 1);
      skeleton.sort((a, b) => Math.abs(a - target) - Math.abs(b - target));
      const unique = [...new Set([...order, ...skeleton].filter(i => i >= 0 && i < count))];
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
            painted = "";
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
      painted = "";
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
        painted = "";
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
