"use client";

import Link from "next/link";
import Image from "next/image";
import { motion } from "framer-motion";
import { FaPhoneAlt, FaWhatsapp, FaMapMarkerAlt, FaRegClock } from "react-icons/fa";

export default function Footer() {
  return (
    <footer data-nav-tone="dark" className="bg-[#002e46] font-[system-ui] text-white">
      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-10 px-6 py-12 md:grid-cols-4">
        <div className="md:col-span-2">
          <Link href="/" aria-label="Benz Architecture home" className="grid h-18 w-41 place-items-center rounded-xl bg-linear-to-r from-white/85 via-white/60 to-transparent">
            <Image src="/benz-header-logo.webp" alt="" width={408} height={209} className="h-auto w-[86%]" unoptimized />
          </Link>
          <p className="mt-3 max-w-md text-sm text-slate-300">
            Premium interiors with transparent pricing, dedicated experts, and
            on-time execution for your dream home.
          </p>

          <div className="mt-6 flex flex-wrap gap-3">
            <motion.a
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.98 }}
              href="tel:+919067777030"
              className="inline-flex items-center gap-2 rounded-md border border-white/20 bg-white/10 px-4 py-2 text-sm font-semibold text-white"
            >
              <FaPhoneAlt />
              Call 90677 77030
            </motion.a>

            <motion.a
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.98 }}
              href="https://wa.me/919067777030"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-md bg-emerald-600 px-4 py-2 text-sm font-semibold text-white"
            >
              <FaWhatsapp />
              WhatsApp
            </motion.a>
          </div>

          <div className="mt-6 space-y-2 text-sm text-slate-300">
            <p className="flex items-center gap-2">
              <FaMapMarkerAlt className="text-fuchsia-300" />
              Serving Pune
            </p>
            <p className="flex items-center gap-2">
              <FaRegClock className="text-fuchsia-300" />
              Mon-Sat, 10:00 AM to 8:00 PM
            </p>
          </div>
        </div>

        <div>
          <h3 className="mb-3 font-semibold text-white">Quick Links</h3>
          <ul className="space-y-2 text-sm text-slate-300">
            {[
              { label: "Home", href: "/" },
              { label: "What We Do", href: "/services" },
              { label: "Locations", href: "/location" },
              { label: "Blog", href: "/blog" },
              { label: "Contact", href: "/contact" },
              { label: "Privacy Policy", href: "/privacy" },
            ].map((item) => (
              <motion.li key={item.label} whileHover={{ x: 5 }}>
                <Link href={item.href} className="hover:text-white">
                  {item.label}
                </Link>
              </motion.li>
            ))}
          </ul>
        </div>

        <div>
          <h3 className="mb-3 font-semibold text-white">Services</h3>
          <ul className="space-y-2 text-sm text-slate-300">
            {[
              { label: "Modular Kitchen", href: "/services/interior-design/kitchen-interior" },
              { label: "Bedroom Interior", href: "/services/interior-design/bedroom" },
              { label: "Living Room Design", href: "/services/interior-design/living-room" },
              { label: "Full Home Interior", href: "/services/interior-design" },
            ].map(({ label, href }) => (
              <motion.li key={href} whileHover={{ x: 5 }}>
                <Link href={href} className="hover:text-white">
                  {label}
                </Link>
              </motion.li>
            ))}
          </ul>
        </div>
      </div>

      <div className="border-t border-white/15 py-4 text-center text-sm text-slate-400">
        © 2016 Benz Architecture. All rights reserved.
      </div>
    </footer>
  );
}
