"use client";

import Image from "next/image";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useMotionValue } from "framer-motion";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import OpenQuoteButton from "../components/OpenQuoteButton";
import { assets, chapters } from "./assets";
import styles from "./walkthrough.module.css";

const ModelView = dynamic(() => import("./model-view"), { ssr: false });
const lastChapter = chapters.length - 1;
const clamp = (number: number) => Math.max(0, Math.min(1, number));

export default function Walkthrough() {
  const root = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const layers = useRef<(HTMLDivElement | null)[]>([]);
  const loaded = useRef(new Set<number>());
  const film = useRef<HTMLVideoElement>(null);
  const progress = useMotionValue(0);
  const update = useRef<() => void>(() => {});
  const [active, setActive] = useState(0);
  const [requestedImages, setRequestedImages] = useState(() => new Set([0, 1]));
  const [enhanced, setEnhanced] = useState(false);
  const [ready, setReady] = useState(false);
  const [filmFailed, setFilmFailed] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(min-width: 900px) and (prefers-reduced-motion: no-preference)");
    const handleChange = () => setEnhanced(media.matches);
    handleChange();
    media.addEventListener("change", handleChange);
    return () => media.removeEventListener("change", handleChange);
  }, []);

  useEffect(() => {
    if (!enhanced || !root.current || !stage.current) return;
    const container = root.current;
    const viewport = stage.current;
    let frame = 0;
    let current = -1;
    let requestedAt = -1;
    let baseLayer = 0;

    function paint() {
      frame = 0;
      const distance = Math.max(1, container.offsetHeight - viewport.offsetHeight);
      const fraction = clamp(-container.getBoundingClientRect().top / distance);
      const position = fraction * lastChapter;
      const lower = Math.floor(position);
      const upper = Math.min(lastChapter, lower + 1);
      const blend = clamp((position - lower - 0.55) / 0.45);
      const easedBlend = blend * blend * (3 - 2 * blend);
      const chapter = easedBlend >= 0.5 ? upper : lower;

      progress.set(fraction);
      if (current !== chapter) {
        current = chapter;
        setActive(chapter);
      }
      if (requestedAt !== lower) {
        requestedAt = lower;
        setRequestedImages((previous) => {
          if (previous.has(lower) && previous.has(upper)) return previous;
          return new Set([...previous, lower, upper]);
        });
      }

      if (loaded.current.has(lower)) baseLayer = lower;
      else if (loaded.current.has(chapter)) baseLayer = chapter;

      layers.current.forEach((layer, index) => {
        if (!layer) return;
        const top = upper !== lower && index === upper && loaded.current.has(index);
        layer.style.opacity = String(top ? (baseLayer === index ? 1 : easedBlend) : Number(index === baseLayer));
        layer.style.zIndex = top ? "1" : "0";
        layer.style.setProperty("--push", String(1.015 + clamp(position - index) * 0.075));
      });

      const video = film.current;
      if (video && Number.isFinite(video.duration) && video.readyState >= 1) {
        const start = Math.min(assets.film?.start ?? 0, video.duration);
        const end = Math.max(start, Math.min(assets.film?.end ?? video.duration, video.duration));
        const time = start + fraction * (end - start);
        if (!video.seeking && Math.abs(video.currentTime - time) > 0.025) video.currentTime = time;
      }
    }

    function schedule() {
      if (!frame) frame = window.requestAnimationFrame(paint);
    }

    update.current = schedule;
    const resize = new ResizeObserver(schedule);
    resize.observe(container);
    window.addEventListener("scroll", schedule, { passive: true });
    schedule();
    return () => {
      update.current = () => {};
      resize.disconnect();
      window.removeEventListener("scroll", schedule);
      window.cancelAnimationFrame(frame);
    };
  }, [enhanced, progress]);

  useEffect(() => {
    update.current();
  }, [active]);

  function jumpToChapter(event: MouseEvent<HTMLAnchorElement>, id: string) {
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    const section = document.getElementById(id);
    if (!section) return;

    event.preventDefault();
    if (location.hash !== event.currentTarget.hash) {
      window.history.pushState(null, "", event.currentTarget.hash);
    }
    section.focus({ preventScroll: true });
    const top = window.scrollY + section.getBoundingClientRect().top;
    window.scrollTo({ top: window.scrollY, behavior: "instant" });
    window.scrollTo({ top, behavior: "smooth" });
  }

  return (
    <div ref={root} data-enhanced={enhanced} className={styles.journey}>
      <div ref={stage} className={styles.stage}>
        {chapters.map((chapter, index) => (
          <div key={chapter.id} ref={(element) => { layers.current[index] = element; }} className={styles.layer}>
            {(index === 0 || (enhanced && requestedImages.has(index))) && (
              <Image
                fill
                sizes="100vw"
                src={chapter.image}
                alt=""
                loading={index === 0 ? "eager" : "lazy"}
                style={{ objectPosition: chapter.position, objectFit: chapter.id === "apartment" ? "contain" : undefined }}
                onLoad={() => { loaded.current.add(index); update.current(); }}
              />
            )}
          </div>
        ))}
        {enhanced && assets.film && !filmFailed && (
          <video
            ref={film}
            aria-hidden="true"
            className={styles.film}
            data-ready={ready}
            src={assets.film.src}
            muted
            playsInline
            preload="auto"
            onLoadedMetadata={() => update.current()}
            onSeeked={() => { setReady(true); update.current(); }}
            onLoadedData={() => { if (progress.get() === 0 && !assets.film?.start) setReady(true); update.current(); }}
            onError={() => { setReady(false); setFilmFailed(true); }}
          />
        )}
        {enhanced && assets.model && (!assets.film || filmFailed) && <ModelView asset={assets.model} progress={progress} />}
      </div>

      <nav className={styles.chapters} aria-label="Walkthrough chapters">
        {chapters.map(({ id, label }, index) => (
          <a key={id} href={`#${id}`} aria-current={active === index ? "location" : undefined} onClick={(event) => jumpToChapter(event, id)}>
            <span className={styles.chapterLabel}>{label}</span>
            <span aria-hidden="true" className={styles.dot} />
          </a>
        ))}
      </nav>

      <div className={styles.story}>
        {chapters.map((chapter, index) => (
          <section className={styles.chapter} key={chapter.id} id={chapter.id} tabIndex={-1} aria-labelledby={`${chapter.id}-title`}>
            <div className={styles.staticVisual} aria-hidden="true">
              <Image
                fill
                sizes="100vw"
                src={chapter.image}
                alt=""
                loading={index === 0 ? "eager" : "lazy"}
                style={{ objectPosition: chapter.position, objectFit: chapter.id === "apartment" ? "contain" : undefined }}
              />
            </div>
            <div className={styles.content}>
              {index === 0 ? (
                <h1 id={`${chapter.id}-title`}>{chapter.title}</h1>
              ) : (
                <h2 id={`${chapter.id}-title`}>{chapter.title}</h2>
              )}
              <p>{chapter.copy}</p>
              {index === 0 && (
                <a className={styles.start} href="#apartment">Enter the apartment <span aria-hidden="true">â†“</span></a>
              )}
              {index === lastChapter && (
                <div className={styles.actions}>
                  <OpenQuoteButton label="Book a consultation" className={styles.primary} />
                  <Link href="/gallery">Explore projects</Link>
                  <Link href="/contact">Contact Benz</Link>
                </div>
              )}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

