"use client";

import Image from "next/image";

const offers = [
  {
    title: "Our services",
    items: [
      "Modular kitchens",
      "Modular wardrobes",
      "Lighting",
      "Flooring",
      "Electrical work",
      "Civil work",
      "False ceiling",
      "Wall design & painting",
    ],
    columns: true,
  },
  {
    title: "Price benefits",
    items: [
      "Flexible payment options - EMI solutions and payment schemes from leading financial partners.",
      "No hidden costs - Transparent costing without last-minute additions.",
    ],
  },
  {
    title: "Warranty",
    items: [
      "Flat 10-year warranty - Stay worry-free with our warranty policy on modular products.",
      "Up to 1-year on-site service warranty on painting, electrical, plumbing and more.",
    ],
  },
];

export default function WhatWeOffer() {
  return (
    <section aria-labelledby="offer-title" className="bg-ivory-deep py-20 text-ink md:py-28">
      <div className="lux-container grid gap-14 lg:grid-cols-12 lg:gap-16">
        <div className="lg:col-span-5">
          <p className="lux-eyebrow">Scope</p>
          <h2 id="offer-title" className="lux-display mt-5 text-[clamp(2.2rem,4vw,3.8rem)] text-charcoal">
            What we offer
          </h2>
          <div className="relative mt-10 aspect-[4/3] overflow-hidden">
            <Image
              src="/residence/approved/travertine-oak-1600.webp"
              alt="Close-up of honed travertine and oak finishes in the Benz residence"
              fill
              sizes="(min-width: 1024px) 38vw, 100vw"
              className="object-cover"
            />
          </div>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new Event("openModal"))}
            className="lux-btn lux-btn--solid mt-10"
          >
            Get a free quote
          </button>
        </div>

        <div className="lg:col-span-7 lg:pt-24">
          {offers.map((offer, index) => (
            <div key={offer.title} className="grid gap-4 border-t border-line py-9 last:border-b sm:grid-cols-[4rem_1fr]">
              <span className="font-display text-lg text-bronze">0{index + 1}</span>
              <div>
                <h3 className="font-display text-[1.85rem] text-charcoal">{offer.title}</h3>
                <ul className={`mt-4 text-[.95rem] leading-relaxed text-stone ${offer.columns ? "grid gap-x-8 gap-y-2 sm:grid-cols-2" : "space-y-3"}`}>
                  {offer.items.map((item) => {
                    const [lead, ...rest] = item.split(" - ");
                    return (
                      <li key={item} className="flex gap-3">
                        <span aria-hidden="true" className="mt-[.7em] h-px w-3 shrink-0 bg-bronze-soft" />
                        <span>
                          {rest.length ? (<><span className="text-ink">{lead}</span> - {rest.join(" - ")}</>) : lead}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
