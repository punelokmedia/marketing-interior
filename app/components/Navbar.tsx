"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { HiChevronDown, HiHome, HiOutlineMenuAlt3, HiPhotograph, HiTag, HiX } from "react-icons/hi";

type DropdownItem = { name: string; href: string };
type MegaDropdownGroup = { title: string; items: DropdownItem[] };
type NavLink = { name: string; href: string; dropdown?: DropdownItem[]; megaDropdown?: MegaDropdownGroup[] };

const PHONE = "+916205878945";

const navLinks: NavLink[] = [
  { name: "Home", href: "/" },
  { name: "About Us", href: "/about" },
  {
    name: "Residential",
    href: "/services/interior-design",
    dropdown: [
      { name: "Interior Design", href: "/services/interior-design" },
      { name: "Custom Interior", href: "/services/Custom-interiorpage" },
    ],
  },
  {
    name: "Commercial",
    href: "/commercial",
    dropdown: [
      { name: "Office Interior", href: "/commercial/office-interiors" },
      { name: "Custom Office Interior", href: "/commercial/custom-office-interiors" },
    ],
  },
  { name: "Our Projects", href: "/gallery" },
  { name: "Walkthrough", href: "/walkthrough" },
  { name: "Services", href: "/services" },
  { name: "Contact Us", href: "/contact" },
];

const openQuote = () => window.dispatchEvent(new Event("openModal"));

export default function Navbar() {
  const pathname = usePathname();
  const [overImage, setOverImage] = useState(true);
  const [activeDropdown, setActiveDropdown] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mobileDropdown, setMobileDropdown] = useState<string | null>(null);
  const [showBottomNav, setShowBottomNav] = useState(false);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const transparent = overImage && !mobileOpen;

  const openDropdown = (name: string) => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = null;
    setActiveDropdown(name);
  };

  const queueDropdownClose = () => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = setTimeout(() => {
      setActiveDropdown(null);
      closeTimerRef.current = null;
    }, 220);
  };

  useEffect(() => {
    // Pages may mark a full-bleed image area with [data-nav-overlay]; the bar stays
    // transparent over it (the cinematic hero) and settles into ivory afterwards.
    const handleScroll = () => {
      const overlay = document.querySelector<HTMLElement>("[data-nav-overlay]");
      const limit = overlay ? overlay.getBoundingClientRect().bottom - 88 : 20 - window.scrollY;
      setOverImage(overlay ? limit > 0 : window.scrollY <= 20);
      setShowBottomNav(window.scrollY > 120);
    };
    const frame = window.requestAnimationFrame(handleScroll);
    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("resize", handleScroll);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("resize", handleScroll);
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setMobileOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileOpen]);

  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname?.startsWith(href));

  return (
    <>
      <header
        className={`fixed inset-x-0 top-0 z-50 w-full transition-[background-color,border-color,color] duration-500 ease-[cubic-bezier(.22,.61,.36,1)] motion-reduce:transition-none ${
          transparent
            ? "border-b border-transparent bg-gradient-to-b from-[#17120e]/55 to-transparent text-ivory"
            : "border-b border-line bg-ivory/95 text-ink backdrop-blur-md"
        }`}
      >
        <nav className="mx-auto flex h-[4.5rem] max-w-[90rem] items-center justify-between gap-6 px-5 md:h-20 md:px-10">
          <Link href="/" className="flex shrink-0 items-center" aria-label="Benz Architecture home">
            <Image
              src="/benz-logo.png"
              alt="Benz Architecture"
              width={256}
              height={256}
              loading="eager"
              className={`h-12 w-auto transition-[filter] duration-500 md:h-[3.6rem] ${transparent ? "brightness-0 invert" : ""}`}
            />
          </Link>

          <div className="hidden items-center gap-6 xl:flex 2xl:gap-8">
            {navLinks.map((link) => {
              const hasMenu = Boolean(link.dropdown || link.megaDropdown);
              return (
                <div
                  key={link.name}
                  className="group relative"
                  onMouseEnter={() => hasMenu && openDropdown(link.name)}
                  onMouseLeave={() => hasMenu && queueDropdownClose()}
                >
                  <Link
                    href={link.href}
                    aria-current={isActive(link.href) ? "page" : undefined}
                    className={`flex items-center gap-1 whitespace-nowrap py-2 text-[.72rem] font-semibold uppercase tracking-[.16em] transition-colors ${
                      transparent ? "text-ivory/90 hover:text-ivory" : "text-ink/80 hover:text-ink"
                    }`}
                    onFocus={() => hasMenu && openDropdown(link.name)}
                  >
                    {link.name}
                    {hasMenu && (
                      <HiChevronDown
                        aria-hidden="true"
                        className={`size-3.5 opacity-70 transition-transform duration-300 ${activeDropdown === link.name ? "rotate-180" : ""}`}
                      />
                    )}
                  </Link>
                  <span
                    aria-hidden="true"
                    className={`absolute inset-x-0 -bottom-0.5 h-px origin-left bg-current transition-transform duration-500 ease-[cubic-bezier(.22,.61,.36,1)] ${
                      isActive(link.href) ? "scale-x-100 opacity-60" : "scale-x-0 group-hover:scale-x-100"
                    } ${transparent ? "text-bronze-light" : "text-bronze"}`}
                  />

                  <AnimatePresence>
                    {hasMenu && activeDropdown === link.name && (
                      <motion.div
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 4 }}
                        transition={{ duration: 0.22, ease: [0.22, 0.61, 0.36, 1] }}
                        onMouseEnter={() => openDropdown(link.name)}
                        onMouseLeave={queueDropdownClose}
                        className="absolute left-1/2 top-full z-20 -translate-x-1/2 pt-4"
                      >
                        <div className="min-w-[15rem] border border-line bg-ivory p-2 shadow-[0_24px_48px_-24px_rgba(29,26,23,.35)]">
                          {link.dropdown?.map((item) => (
                            <Link
                              key={item.name}
                              href={item.href}
                              onBlur={queueDropdownClose}
                              className="block px-4 py-3 text-sm text-ink transition-colors hover:bg-ivory-deep hover:text-bronze"
                            >
                              {item.name}
                            </Link>
                          ))}
                          {link.megaDropdown?.map((group) => (
                            <div key={group.title} className="px-4 py-2">
                              <p className="lux-eyebrow">{group.title}</p>
                              {group.items.map((item) => (
                                <Link key={item.name} href={item.href} className="block py-1.5 text-sm text-ink hover:text-bronze">
                                  {item.name}
                                </Link>
                              ))}
                            </div>
                          ))}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>

          <div className="hidden items-center gap-5 xl:flex">
            <a
              href={`tel:${PHONE}`}
              className={`text-[.72rem] font-semibold uppercase tracking-[.16em] transition-colors ${
                transparent ? "text-ivory/90 hover:text-ivory" : "text-ink/80 hover:text-bronze"
              }`}
            >
              +91 62058 78945
            </a>
            <button type="button" onClick={openQuote} className={`lux-btn ${transparent ? "lux-btn--ghost-light" : "lux-btn--solid"} !min-h-[2.6rem] !px-5`}>
              Get a free quote
            </button>
          </div>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className={`inline-flex size-11 items-center justify-center border xl:hidden ${
              transparent ? "border-ivory/50 text-ivory" : "border-line text-ink"
            }`}
            aria-expanded={mobileOpen}
            aria-controls="mobile-navigation-menu"
            aria-label={mobileOpen ? "Close menu" : "Open menu"}
          >
            {mobileOpen ? <HiX className="size-5" /> : <HiOutlineMenuAlt3 className="size-5" />}
          </button>
        </nav>

        {mobileOpen && (
          <div
            id="mobile-navigation-menu"
            className="max-h-[calc(100svh-4.5rem)] overflow-y-auto border-t border-line bg-ivory px-5 pb-8 pt-2 xl:hidden"
          >
            <ul>
              {navLinks.map((link) => {
                const hasMenu = Boolean(link.dropdown || link.megaDropdown);
                return (
                  <li key={link.name} className="border-b border-line">
                    <div className="flex items-center justify-between">
                      <Link
                        href={link.href}
                        onClick={() => setMobileOpen(false)}
                        aria-current={isActive(link.href) ? "page" : undefined}
                        className="flex-1 py-4 font-display text-2xl text-ink"
                      >
                        {link.name}
                      </Link>
                      {hasMenu && (
                        <button
                          type="button"
                          onClick={() => setMobileDropdown((prev) => (prev === link.name ? null : link.name))}
                          className="flex size-11 items-center justify-center text-stone"
                          aria-expanded={mobileDropdown === link.name}
                          aria-label={`Toggle ${link.name} submenu`}
                        >
                          <HiChevronDown className={`size-5 transition-transform ${mobileDropdown === link.name ? "rotate-180" : ""}`} />
                        </button>
                      )}
                    </div>
                    <AnimatePresence initial={false}>
                      {hasMenu && mobileDropdown === link.name && (
                        <motion.div
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: "auto" }}
                          exit={{ opacity: 0, height: 0 }}
                          transition={{ duration: 0.25, ease: [0.22, 0.61, 0.36, 1] }}
                          className="overflow-hidden"
                        >
                          <div className="grid pb-3 pl-1">
                            {[...(link.dropdown ?? []), ...(link.megaDropdown?.flatMap((group) => group.items) ?? [])].map((item) => (
                              <Link
                                key={item.name}
                                href={item.href}
                                onClick={() => setMobileOpen(false)}
                                className="py-2.5 text-sm uppercase tracking-[.14em] text-stone"
                              >
                                {item.name}
                              </Link>
                            ))}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </li>
                );
              })}
            </ul>
            <div className="mt-6 grid gap-3">
              <a href={`tel:${PHONE}`} className="lux-btn lux-btn--ghost text-ink">Call +91 62058 78945</a>
              <button
                type="button"
                onClick={() => {
                  openQuote();
                  setMobileOpen(false);
                }}
                className="lux-btn lux-btn--solid"
              >
                Get a free quote
              </button>
            </div>
          </div>
        )}
      </header>

      <nav
        aria-label="Quick mobile navigation"
        className={`mobile-bottom-nav fixed inset-x-0 bottom-0 z-[60] border-t border-line bg-ivory/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md transition-[opacity,transform,visibility] duration-500 ease-[cubic-bezier(.22,.61,.36,1)] motion-reduce:transition-none md:hidden ${
          showBottomNav && !mobileOpen ? "visible translate-y-0 opacity-100" : "invisible translate-y-full opacity-0"
        }`}
      >
        <div className="mx-auto grid h-16 max-w-md grid-cols-5 items-center text-[.6rem] font-semibold uppercase tracking-[.14em] text-stone">
          <Link href="/about" className="flex min-h-12 flex-col items-center justify-center gap-1" aria-label="Company">
            <HiHome className="size-[1.15rem] text-ink" aria-hidden="true" />
            <span>Company</span>
          </Link>
          <Link href="/services" className="flex min-h-12 flex-col items-center justify-center gap-1" aria-label="Offers">
            <HiTag className="size-[1.15rem] text-ink" aria-hidden="true" />
            <span>Offers</span>
          </Link>
          <Link href="/" className="flex min-h-12 items-center justify-center" aria-label="Go to home">
            <Image src="/benz-logo.png" alt="" width={256} height={256} loading="eager" className="size-11 object-contain" />
          </Link>
          <Link href="/gallery" className="flex min-h-12 flex-col items-center justify-center gap-1" aria-label="Gallery">
            <HiPhotograph className="size-[1.15rem] text-ink" aria-hidden="true" />
            <span>Gallery</span>
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="flex min-h-12 flex-col items-center justify-center gap-1 uppercase"
            aria-expanded={mobileOpen}
            aria-controls="mobile-navigation-menu"
            aria-label={mobileOpen ? "Close menu" : "Open menu"}
          >
            {mobileOpen ? <HiX className="size-[1.15rem] text-ink" aria-hidden="true" /> : <HiOutlineMenuAlt3 className="size-[1.15rem] text-ink" aria-hidden="true" />}
            <span>Menu</span>
          </button>
        </div>
      </nav>
    </>
  );
}
