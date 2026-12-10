"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { motion, useMotionValue, useTransform } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import OpenQuoteButton from "../OpenQuoteButton";
import { chapterAt, chapters } from "./walkthrough-path";
import styles from "./hero.module.css";

const CinematicWalkthrough = dynamic(() => import("./cinematic-walkthrough"), { ssr: false });
const POSTER = "/residence/cinematic-v2/opening-facade.webp";
const PORTRAIT_POSTER = "/residence/cinematic-v2/opening-facade-portrait.webp";

export default function ResidentialHero() {
  const hero = useRef<HTMLElement>(null);
  const [mode, setMode] = useState<"static" | "cinematic">("static");
  const [stage, setStage] = useState(0);
  const [hasScrolled, setHasScrolled] = useState(false);
  const [mobileWalkthrough, setMobileWalkthrough] = useState(false);
  const progress = useMotionValue(0);
  const walkthroughOpacity = useTransform(progress, [0, 0.008], [0, 1]);
  const fade = useTransform(progress, [0, 0.08, 0.26], [1, 1, 0]);
  const lift = useTransform(progress, [0, 0.26], [0, -22]);
  const shade = useTransform(progress, [0, 0.12, 0.43], [1, 1, 0.28]);
  const pointerEvents = useTransform(progress, (value) => value < 0.25 ? "auto" : "none");

  useEffect(() => {
    const element = hero.current;
    if (!element) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const mobile = window.matchMedia("(max-width: 767px), (pointer: coarse)");
    const connection = (navigator as Navigator & { connection?: EventTarget & { saveData?: boolean } }).connection;
    let disposed = false;
    let cleanup: (() => void) | undefined;
    let version = 0;

    async function configure() {
      const revision = ++version;
      cleanup?.();
      cleanup = undefined;
      progress.set(0);
      setStage(0);

      if (reduced.matches || ((connection?.saveData || mobile.matches) && !mobileWalkthrough)) {
        setHasScrolled(false);
        setMode("static");
        return;
      }
      setMode("cinematic");
      const [{ gsap }, { ScrollTrigger }] = await Promise.all([import("gsap"), import("gsap/ScrollTrigger")]);
      if (disposed || revision !== version) return;
      gsap.registerPlugin(ScrollTrigger);
      const update = ({ progress: value }: { progress: number }) => {
        progress.set(value);
        if (value > 0) setHasScrolled(true);
        setStage(chapterAt(value));
      };
      const trigger = ScrollTrigger.create({
        trigger: element,
        start: "top top",
        end: "bottom bottom",
        onUpdate: update,
        onRefresh: update,
      });
      update(trigger);
      cleanup = () => trigger.kill();
    }
    const refresh = () => { void configure().catch(() => { if (!disposed) setMode("static"); }); };
    refresh();
    reduced.addEventListener("change", refresh);
    mobile.addEventListener("change", refresh);
    connection?.addEventListener("change", refresh);
    return () => {
      disposed = true;
      cleanup?.();
      reduced.removeEventListener("change", refresh);
      mobile.removeEventListener("change", refresh);
      connection?.removeEventListener("change", refresh);
    };
  }, [progress, mobileWalkthrough]);

  return (
    <section ref={hero} className={styles.hero} data-mode={mode} data-nav-overlay aria-labelledby="benz-hero-title">
      <div className={styles.viewport}>
        <div className={styles.media} aria-hidden="true">
          <picture>
            <source media="(max-aspect-ratio: 19/20)" srcSet={PORTRAIT_POSTER} />
            <Image src={POSTER} fill sizes="100vw" alt="" fetchPriority="high" loading="eager" />
          </picture>
        </div>
        {mode === "cinematic" && hasScrolled && (
          <motion.div className={styles.walkthrough} style={{ opacity: walkthroughOpacity }} aria-hidden="true">
            <CinematicWalkthrough progress={progress} />
          </motion.div>
        )}
        <motion.div className={styles.scrim} aria-hidden="true" style={{ opacity: shade }} />
        <motion.div
          className={styles.intro}
          style={{ opacity: fade, y: lift, pointerEvents }}
        >
          <p className={styles.brand}>Benz Architecture &amp; Interiors · Pune</p>
          <h1 id="benz-hero-title">Designing Spaces.<br /><em>Defining Lifestyles.</em></h1>
          <p className={styles.description}>Experience architecture and interiors crafted around the way you live.</p>
          <div className={styles.actions}>
            <Link href="/gallery" className="lux-btn lux-btn--bronze">Explore Our Projects</Link>
            <OpenQuoteButton className="lux-btn lux-btn--ghost-light" label="Book a Consultation" />
            {!mobileWalkthrough && mode === "static" && (
              <button type="button" className={styles.mobileWalkthrough} onClick={() => setMobileWalkthrough(true)}>
                Enable 3D walkthrough
              </button>
            )}
          </div>
        </motion.div>
        <div className={styles.footer}>
          <span className={styles.chapter} aria-hidden="true"><b>{String(stage + 1).padStart(2, "0")}</b>{chapters[stage][1]}</span>
          <div className={styles.track} aria-hidden="true"><motion.div style={{ scaleX: progress }} /></div>
          <span className={styles.indicator} aria-hidden="true"><span />Scroll</span>
        </div>
      </div>
    </section>
  );
}
