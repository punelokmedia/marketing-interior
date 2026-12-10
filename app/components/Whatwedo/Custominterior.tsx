"use client";

import InteriorCard from "./Interiorcard";

const interiors = [
  {
    title: "Modular Kitchen",
    image: "/kitchen-interior/ImgHunt_Pinterest_20260905_a0df66c467b3784d415f7bda26b1aa8d.jpeg",
  },
  {
    title: "Wardrobe",
    image: "/Wardrobe-Storage/ImgHunt_Pinterest_20260905_516315448f0cc40d49da0d3f9b427924.jpeg",
  },
  {
    title: "Living Room",
    image: "/walkthrough/living.webp",
  },
  {
    title: "Bedroom",
    image: "/bedroom/ImgHunt_Pinterest_20260905_cd600f14b1d43eec0e68192b25af814b.jpeg",
  },
];

export default function CustomInterior() {
  return (
    <section className="bg-white py-20">
      <div className="max-w-7xl mx-auto px-6">
        {/* HEADING */}
        <h2 className="text-3xl md:text-4xl font-bold text-gray-800 text-center">
          Custom Interiors for Every Space
        </h2>

        <p className="text-center text-gray-500 mt-3">
          Explore tailored interior solutions designed for your lifestyle.
        </p>

        {/* GRID */}
        <div className="mt-12 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-6">
          {interiors.map((item, index) => (
            <InteriorCard key={index} title={item.title} image={item.image} />
          ))}
        </div>
      </div>
    </section>
  );
}
