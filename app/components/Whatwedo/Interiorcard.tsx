"use client";

import { motion } from "framer-motion";
import Image from "next/image";

export default function InteriorCard({
  title,
  image,
}: {
  title: string;
  image: string;
}) {
  return (
    <motion.div
      whileHover={{ scale: 1.03 }}
      className="relative h-[280px] rounded-2xl overflow-hidden group"
    >
      {/* IMAGE */}
      <Image
        src={image}
        alt={title}
        fill
        sizes="(max-width: 639px) 100vw, (max-width: 767px) 50vw, 25vw"
        className="object-cover transition duration-500 group-hover:scale-110"
      />

      {/* OVERLAY */}
      <div className="absolute inset-0 bg-black/30 group-hover:bg-black/50 transition duration-300" />

      {/* TEXT */}
      <div className="absolute bottom-4 left-4 text-white">
        <h3 className="text-lg font-semibold">{title}</h3>
      </div>
    </motion.div>
  );
}
