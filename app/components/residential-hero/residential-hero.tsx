"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { motion, useMotionValue, useTransform } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import OpenQuoteButton from "../OpenQuoteButton";
import CinematicSequence from "./cinematic-sequence";
import styles from "./hero.module.css";

const ResidenceCanvas = dynamic(() => import("./residence-canvas"), { ssr: false });
const scenes = ["The residence", "Inside the plan", "The living room"];
// first frame of the approved journey (same camera as the Phase 8 golden-hour still)
const POSTER = "/residence/approved/golden-exterior-1600.webp";

export default function ResidentialHero() {
  const hero = useRef<HTMLElement>(null);
  const [mode, setMode] = useState<"static" | "cinematic">("static");
  const [stage, setStage] = useState(0);
  const [exploring, setExploring] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const progress = useMotionValue(0);
  const fade = useTransform(progress, [0, 0.08, 0.26], [1, 1, 0]);
  const lift = useTransform(progress, [0, 0.26], [0, -22]);
  const shade = useTransform(progress, [0, 0.12, 0.43], [1, 1, 0.28]);
  const pointerEvents = useTransform(progress, (value) => value < 0.25 ? "auto" : "none");

  useEffect(() => {
    const element = hero.current;
    if (!element) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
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

      if (reduced.matches || connection?.saveData) {
        setMode("static");
        return;
      }
      setMode("cinematic");
      const [{ gsap }, { ScrollTrigger }] = await Promise.all([import("gsap"), import("gsap/ScrollTrigger")]);
      if (disposed || revision !== version) return;
      gsap.registerPlugin(ScrollTrigger);
      const update = ({ progress: value }: { progress: number }) => {
        progress.set(value);
        // chapter boundaries of the Phase 9 journey: cutaway starts at frame 490, terrace at 740 (of 984)
        setStage(value < .49 ? 0 : value < .75 ? 1 : 2);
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
    connection?.addEventListener("change", refresh);
    return () => {
      disposed = true;
      cleanup?.();
      reduced.removeEventListener("change", refresh);
      connection?.removeEventListener("change", refresh);
    };
  }, [progress]);

  return (
    <section ref={hero} className={styles.hero} data-mode={mode} data-nav-overlay aria-labelledby="benz-hero-title">
      <div className={styles.viewport}>
        <div className={styles.media} aria-hidden="true">
          <Image src={POSTER} fill sizes="100vw" alt="" preload />
        </div>
        {mode === "cinematic" && <CinematicSequence progress={progress} />}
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
          </div>
        </motion.div>
        <div className={styles.footer}>
          <span className={styles.chapter} aria-hidden="true"><b>0{stage + 1}</b>{scenes[stage]}</span>
          <div className={styles.track} aria-hidden="true"><motion.div style={{ scaleX: progress }} /></div>
          <span className={styles.indicator} aria-hidden="true"><span />Scroll</span>
          <button type="button" className={styles.explore} onClick={() => {
            dialog.current?.showModal();
            setExploring(true);
          }}>Explore in 3D <span aria-hidden="true">↗</span></button>
        </div>
      </div>
      <dialog ref={dialog} className={styles.explorer} aria-labelledby="explorer-title" onClose={() => setExploring(false)}>
        <header>
          <div>
            <h2 id="explorer-title">Explore the residence</h2>
            <p>Drag to orbit. Scroll or pinch to zoom.</p>
          </div>
          <form method="dialog"><button type="submit">Close</button></form>
        </header>
        {exploring && <ResidenceCanvas />}
      </dialog>
    </section>
  );
}
