"use client";

import Link from "next/link";
import { useState } from "react";
import { FaCouch, FaDoorOpen, FaUtensils } from "react-icons/fa";
import styles from "./HomeContent.module.css";

const choices = [
  { title: "Full Home", href: "/estimate/full-home", description: "Get an approximate cost for your full home interiors.", icon: FaCouch },
  { title: "Kitchen", href: "/estimate/kitchen", description: "Get an approximate cost for your kitchen interior.", icon: FaUtensils },
  { title: "Wardrobe", href: "/estimate/wardrobe", description: "Get an approximate cost for your wardrobe.", icon: FaDoorOpen },
];

export default function EstimateSection() {
  const [selected, setSelected] = useState(choices[0].href);

  return (
    <section id="home-estimates" className={`${styles.wrap} ${styles.estimates}`} aria-labelledby="home-estimates-title">
      <h2 id="home-estimates-title">Get an estimate for your Pune home</h2>
      <p>Choose the area you want to design to request an estimate.</p>
      <div className={styles.estimatePanel}>
        <fieldset aria-label="Estimate type" className={styles.estimateChoices}>
          {choices.map(({ title, href, description, icon: Icon }) => (
            <label key={href} className={styles.estimateChoice}>
              <input type="radio" name="home-estimate" value={href} checked={selected === href} onChange={() => setSelected(href)} />
              <span><Icon aria-hidden="true" /><strong>{title}</strong><small>{description}</small></span>
            </label>
          ))}
        </fieldset>
        <Link href={selected} className={styles.gold}>Calculate estimate <span aria-hidden="true">→</span></Link>
      </div>
    </section>
  );
}
