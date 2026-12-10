"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { HiChevronDown, HiHome, HiOutlineMenuAlt3, HiPhotograph, HiTag, HiX } from "react-icons/hi";
import { HiPhone } from "react-icons/hi2";
import styles from "./Navbar.module.css";

const phone = "+919067777034";
const phoneLabel = "+91 90677 77034";
const links = [
  { label: "Projects", href: "/gallery" },
  { label: "About Us", href: "/about" },
  { label: "Contact", href: "/contact" },
];
const serviceLinks = [
  { label: "All Services", href: "/services" },
  { label: "Residential Interior Design", href: "/services/interior-design" },
  { label: "Custom Interiors", href: "/services/Custom-interiorpage" },
  { label: "Commercial Interiors", href: "/commercial" },
  { label: "Office Interiors", href: "/commercial/office-interiors" },
  { label: "Custom Office Interiors", href: "/commercial/custom-office-interiors" },
  { label: "3D Walkthrough", href: "/walkthrough" },
];

export default function Navbar() {
  const pathname = usePathname();
  const [overHomeHero, setOverHomeHero] = useState(true);
  const [overDarkSection, setOverDarkSection] = useState(false);
  const [servicesOpen, setServicesOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [showBottomNav, setShowBottomNav] = useState(false);
  const services = useRef<HTMLDivElement>(null);
  const servicesButton = useRef<HTMLButtonElement>(null);
  const mobileButton = useRef<HTMLButtonElement>(null);
  const bar = useRef<HTMLElement>(null);
  const logoOnly = pathname === "/" && overHomeHero && !overDarkSection;

  useEffect(() => {
    const overlay = document.querySelector<HTMLElement>("[data-nav-overlay]");
    const darkSections = Array.from(document.querySelectorAll<HTMLElement>("[data-nav-tone='dark']"));
    const update = () => {
      const overlayBottom = overlay?.getBoundingClientRect().bottom ?? 0;
      const bounds = bar.current?.getBoundingClientRect();
      const overlapsDarkSection = bounds ? darkSections.some((section) => {
        const { top, bottom } = section.getBoundingClientRect();
        return top < bounds.bottom && bottom > bounds.top;
      }) : false;
      const insideHomeHero = pathname === "/" && overlayBottom > 0;
      setOverHomeHero(insideHomeHero);
      setOverDarkSection(overlapsDarkSection);
      if (insideHomeHero && !overlapsDarkSection) {
        setMobileOpen(false);
        setServicesOpen(false);
      }
      setShowBottomNav(window.scrollY > 120);
    };
    const frame = window.requestAnimationFrame(update);
    const observer = new ResizeObserver(update);
    if (overlay) observer.observe(overlay);
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [pathname]);

  useEffect(() => {
    if (!servicesOpen && !mobileOpen) return;
    const outside = (event: PointerEvent) => {
      if (!services.current?.contains(event.target as Node)) setServicesOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (mobileOpen) {
        setMobileOpen(false);
        mobileButton.current?.focus();
      } else {
        setServicesOpen(false);
        servicesButton.current?.focus();
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [servicesOpen, mobileOpen]);

  const isActive = (href: string) => pathname === href || (href !== "/" && pathname?.startsWith(href + "/"));
  const closeMenus = () => {
    setServicesOpen(false);
    setMobileOpen(false);
  };
  const renderLink = ({ href, label }: (typeof links)[number]) => (
    <Link key={href} href={href} onClick={closeMenus} aria-current={isActive(href) ? "page" : undefined} className={styles.navLink}>
      {label}
    </Link>
  );

  return (
    <>
      <header className={styles.header} data-logo-only={logoOnly} data-tone={overDarkSection ? "dark" : "light"}>
        <nav ref={bar} aria-label="Main navigation" className={styles.bar}>
          <Link href="/" onClick={closeMenus} className={styles.logo} aria-label="Benz Architecture home">
            <Image src="/benz-header-logo.webp" alt="" width={408} height={209} loading="eager" unoptimized />
          </Link>
          <div className={styles.desktopLinks}>
            {renderLink({ href: "/", label: "Home" })}
            <div className={styles.services} ref={services} onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) setServicesOpen(false);
            }}>
              <button
                type="button"
                ref={servicesButton}
                className={styles.navLink}
                data-active={serviceLinks.some(({ href }) => isActive(href))}
                aria-expanded={servicesOpen}
                aria-controls="desktop-services-menu"
                onClick={() => setServicesOpen((open) => !open)}
              >
                Services <HiChevronDown aria-hidden="true" className={styles.chevron} />
              </button>
              <ul className={styles.dropdown} id="desktop-services-menu" hidden={!servicesOpen}>
                {serviceLinks.map(({ href, label }) => (
                  <li key={href}>
                    <Link href={href} onClick={closeMenus} aria-current={pathname === href ? "page" : undefined}>{label}</Link>
                  </li>
                ))}
              </ul>
            </div>
            {links.map(renderLink)}
          </div>
          <div className={styles.actions}>
            <a href={`tel:${phone}`} className={styles.call}>
              <HiPhone aria-hidden="true" /> {phoneLabel}
            </a>
            <button type="button" className={styles.quote} onClick={() => {
              closeMenus();
              window.dispatchEvent(new Event("openModal"));
            }}>
              Get Free Quote
            </button>
            <button
              type="button"
              ref={mobileButton}
              className={styles.menuToggle}
              onClick={() => setMobileOpen((open) => !open)}
              aria-expanded={mobileOpen}
              aria-controls="mobile-navigation-menu"
              aria-label={mobileOpen ? "Close menu" : "Open menu"}
            >
              {mobileOpen ? <HiX aria-hidden="true" /> : <HiOutlineMenuAlt3 aria-hidden="true" />}
            </button>
          </div>
        </nav>

        <div className={styles.mobileMenu} id="mobile-navigation-menu" hidden={!mobileOpen}>
          {renderLink({ href: "/", label: "Home" })}
          <details>
            <summary>Services <HiChevronDown aria-hidden="true" className={styles.chevron} /></summary>
            <ul>
              {serviceLinks.map(({ href, label }) => (
                <li key={href}>{renderLink({ href, label })}</li>
              ))}
            </ul>
          </details>
          {links.map(renderLink)}
          <a href={`tel:${phone}`} className={styles.mobileCall}><HiPhone aria-hidden="true" /> {phoneLabel}</a>
        </div>
      </header>

      <nav
        aria-label="Quick mobile navigation"
        className={`mobile-bottom-nav fixed inset-x-0 bottom-0 z-[60] border-t border-line bg-ivory/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md transition-[opacity,transform,visibility] duration-500 ease-[cubic-bezier(.22,.61,.36,1)] motion-reduce:transition-none md:hidden ${
          showBottomNav && !mobileOpen && !logoOnly ? "visible translate-y-0 opacity-100" : "invisible translate-y-full opacity-0"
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
