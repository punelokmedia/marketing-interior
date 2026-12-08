import Image from "next/image";
import Link from "next/link";

const stats = [
  { number: "9562+", label: "Homes delivered" },
  { number: "30+", label: "Expert interior designers" },
  { number: "5", label: "Experience centres" },
  { number: "4.6+", label: "Customer satisfaction" },
];

const promises = [
  { title: "45-day move-in guarantee", text: "A fixed handover date, planned from the first measurement." },
  { title: "Flat 10-year warranty", text: "Cover on modular products, backed by on-site service." },
  { title: "No hidden cost", text: "Transparent estimates without last-minute additions." },
];

/** Continuation of the cinematic hero: same residence, same light, now in daylight editorial form. */
export default function WhyChoose() {
  return (
    <section aria-labelledby="practice-title" className="bg-ivory text-ink">
      {/* charcoal -> ivory hand-off from the hero */}
      <div className="h-24 bg-gradient-to-b from-charcoal to-ivory md:h-32" aria-hidden="true" />

      <div className="lux-container grid gap-14 pb-20 md:grid-cols-12 md:gap-10 md:pb-28">
        <div className="md:col-span-5 md:pt-6">
          <p className="lux-eyebrow">The practice</p>
          <h2 id="practice-title" className="lux-display mt-6 text-[clamp(2.4rem,4.6vw,4.4rem)] text-charcoal">
            Why choose Benz Architecture?
          </h2>
          <p className="lux-body mt-7 max-w-md">
            Architecture, interiors, planning and design from one studio. Every residence is drawn, detailed
            and visualised before work begins, so what you approve is what we build.
          </p>
          <div className="mt-10 flex flex-wrap items-center gap-8">
            <Link href="/walkthrough" className="lux-link text-charcoal">
              Explore the residential walkthrough <span aria-hidden="true">↗</span>
            </Link>
          </div>
        </div>

        <figure className="relative md:col-span-7">
          <div className="relative aspect-[4/5] overflow-hidden sm:aspect-[3/2]">
            <Image
              src="/residence/approved/golden-exterior-1600.webp"
              alt="Benz residence tower at golden hour, with curved limestone terraces and bronze glazing"
              fill
              sizes="(min-width: 768px) 58vw, 100vw"
              className="object-cover"
            />
          </div>
          <div className="absolute -bottom-10 left-6 hidden w-[38%] border-[6px] border-ivory shadow-[0_30px_60px_-30px_rgba(29,26,23,.5)] sm:block md:-left-14">
            <div className="relative aspect-square">
              <Image
                src="/residence/approved/penthouse-plan-800.webp"
                alt="Furnished penthouse plan seen from above"
                fill
                sizes="20vw"
                className="object-cover"
              />
            </div>
          </div>
          <figcaption className="mt-4 text-right text-[.66rem] uppercase tracking-[.2em] text-stone sm:mt-5">
            Benz Residence · golden hour · penthouse plan
          </figcaption>
        </figure>
      </div>

      <div className="border-y border-line">
        <ul className="lux-container grid divide-line md:grid-cols-3 md:divide-x">
          {promises.map((item, index) => (
            <li key={item.title} className="border-b border-line py-9 last:border-b-0 md:border-b-0 md:px-10 md:first:pl-0 md:last:pr-0">
              <span className="font-display text-sm text-bronze">0{index + 1}</span>
              <h3 className="mt-3 font-display text-2xl text-charcoal">{item.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-stone">{item.text}</p>
            </li>
          ))}
        </ul>
      </div>

      <div className="bg-charcoal text-ivory">
        <dl className="lux-container grid grid-cols-2 gap-y-12 py-16 md:grid-cols-4 md:py-20">
          {stats.map((item) => (
            <div key={item.label} className="flex flex-col-reverse border-l border-white/15 pl-5 md:pl-8">
              <dt className="mt-3 text-[.66rem] font-semibold uppercase tracking-[.2em] text-ivory/70">{item.label}</dt>
              <dd className="font-display text-[clamp(2.6rem,4.5vw,4rem)] leading-none text-bronze-light">{item.number}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
