import { FaPhoneAlt, FaWhatsapp } from "react-icons/fa";

const PHONE = "+919067777030";

/** Compact contact dock: one quiet capsule instead of two saturated floating buttons. */
export default function FloatingContactBar() {
  const item =
    "group relative flex size-11 items-center justify-center text-ivory/85 transition-colors duration-300 hover:text-bronze-light focus-visible:outline focus-visible:outline-1 focus-visible:-outline-offset-4 focus-visible:outline-bronze-light";
  const label =
    "pointer-events-none absolute right-[calc(100%+.75rem)] whitespace-nowrap border border-line bg-ivory px-3 py-1.5 text-[.62rem] font-semibold uppercase tracking-[.16em] text-ink opacity-0 transition-opacity duration-300 group-hover:opacity-100 group-focus-visible:opacity-100 max-md:hidden";

  return (
    <aside
      aria-label="Contact Benz Architecture"
      data-home-contact-dock
      className="fixed right-6 top-1/2 z-40 hidden -translate-y-1/2 md:block"
    >
      <div className="flex flex-col divide-y divide-white/15 border border-white/15 bg-charcoal/90 shadow-[0_18px_40px_-18px_rgba(0,0,0,.6)] backdrop-blur-md">
        <a href={`tel:${PHONE}`} className={item} aria-label="Call Benz Architecture">
          <FaPhoneAlt className="size-[.9rem]" aria-hidden="true" />
          <span className={label}>Call +91 90677 77030</span>
        </a>
        <a href={`https://wa.me/${PHONE.slice(1)}`} target="_blank" rel="noreferrer" className={item} aria-label="Chat on WhatsApp (opens in a new tab)">
          <FaWhatsapp className="size-[1.05rem]" aria-hidden="true" />
          <span className={label}>WhatsApp</span>
        </a>
      </div>
    </aside>
  );
}
