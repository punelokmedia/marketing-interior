"use client";

import Link from "next/link";
import Image from "next/image";

const budgetPhoto = (number: number) =>
  `/budget/From Klickpin.com- 624733779604053144-pin-id-624733779604053144-carousel-${number}.jpg`;

const designs = [
  { images: [budgetPhoto(1)], type: "2BHK", note: "Compact city homes", href: "/designs/2bhk" },
  { images: ["/3bhk/ChatGPT Image Sep 8, 2026, 01_55_30 PM (2).png"], type: "3BHK", note: "Family residences", href: "/designs/3bhk" },
  { images: ["https://images.unsplash.com/photo-1600607687939-ce8a6c25118c"], type: "4BHK", note: "Signature living" },
];

export default function BudgetSection() {
  return (
    <section id="budget" aria-labelledby="budget-title" className="bg-ivory py-20 text-ink md:py-28">
      <div className="lux-container">
        <div className="grid gap-8 border-b border-line pb-10 md:grid-cols-12 md:items-end">
          <div className="md:col-span-7">
            <p className="lux-eyebrow">Residences</p>
            <h2 id="budget-title" className="lux-display mt-5 text-[clamp(2.2rem,4vw,3.8rem)] text-charcoal">
              Homes for every budget
            </h2>
          </div>
          <div className="md:col-span-5 md:pl-6">
            <p className="lux-body">
              Our interior designers work with you keeping in mind your requirements and budget.
            </p>
            <button
              type="button"
              onClick={() => window.dispatchEvent(new Event("openModal"))}
              className="lux-btn lux-btn--solid mt-6"
            >
              Get a free quote
            </button>
          </div>
        </div>

        <ul className="mt-12 grid gap-x-8 gap-y-14 md:grid-cols-3">
          {designs.map((item, index) => (
            <li key={item.type} className={`group ${index === 1 ? "md:mt-16" : ""}`}>
              <div className="relative overflow-hidden bg-ivory-deep">
                <div className="flex snap-x snap-mandatory overflow-x-auto" role="region" aria-label={`${item.type} photo catalog`}>
                  {item.images.map((image, photoIndex) => (
                    <div key={image} className="relative aspect-[4/5] w-full shrink-0 snap-center">
                      <Image
                        src={image}
                        alt={`Interior design catalog photo ${photoIndex + 1} for ${item.type}`}
                        fill
                        sizes="(min-width: 768px) 30vw, 100vw"
                        className="object-cover transition-transform duration-[1200ms] ease-[cubic-bezier(.22,.61,.36,1)] group-hover:scale-[1.03] motion-reduce:transition-none"
                        unoptimized={image.startsWith("http")}
                      />
                    </div>
                  ))}
                </div>
                {item.href && (
                  <Link
                    href={item.href}
                    aria-label={`Explore the ${item.type} design catalog`}
                    className="absolute inset-0 focus-visible:outline focus-visible:outline-1 focus-visible:-outline-offset-8 focus-visible:outline-ivory"
                  />
                )}
              </div>
              <div className="mt-5 flex items-baseline justify-between gap-4 border-b border-line pb-4">
                <h3 className="font-display text-3xl text-charcoal">{item.type}</h3>
                <span className="text-[.66rem] font-semibold uppercase tracking-[.2em] text-stone">{item.note}</span>
              </div>
              {item.href && (
                <Link href={item.href} className="lux-link mt-4 text-charcoal" tabIndex={-1} aria-hidden="true">
                  View designs <span>→</span>
                </Link>
              )}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
