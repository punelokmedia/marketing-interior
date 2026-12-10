import Image from "next/image";
import Link from "next/link";
import { HiArrowRight, HiCalendarDays, HiCheckBadge, HiChevronDown, HiHomeModern, HiOutlineBuildingOffice2, HiOutlineEnvelope, HiOutlinePaperAirplane, HiOutlineUser, HiTag, HiTruck, HiWrenchScrewdriver } from "react-icons/hi2";
import { FaPhoneAlt, FaWhatsapp } from "react-icons/fa";
import OpenQuoteButton from "../OpenQuoteButton";
import EstimateSection from "./Estimatesection";
import styles from "./HomeContent.module.css";

const stats = [
  ["9,562+", "Homes delivered"], ["30+", "Interior designers"], ["5", "Experience centres"], ["4.6+", "Customer satisfaction"],
];
const partners = [
  ["Saint-Gobain", "/logos/saint-gobain.png"], ["Häfele", "/logos/hafele-logo.png"],
  ["CenturyPly", "/logos/Century-Plyboards-Logo.png"], ["Greenlam", "/logos/Greenlam-Laminates-logo.png"],
  ["Ebco", "/logos/ebco-private-.png"], ["Kohler", "/logos/kohler-.png"],
];
const clients = [
  ["World Development Corporation", "client-world-development"], ["Harbinger Group", "client-harbinger"],
  ["Talentica", "client-talentica"], ["Nitor", "client-nitor"], ["Cybage", "client-cybage"],
];
const guarantees = [
  { label: "45-day move-in guarantee", icon: HiCalendarDays },
  { label: "10-year modular warranty", icon: HiCheckBadge },
  { label: "No hidden costs", icon: HiTag },
];
const residences = [
  { title: "2BHK", image: "home-2bhk", href: "/designs/2bhk", alt: "Two-bedroom home exterior with white stone and a landscaped approach" },
  { title: "3BHK", image: "home-3bhk", href: "/designs/3bhk", alt: "Three-bedroom home exterior with timber accents and warm lighting" },
  { title: "4BHK", image: "home-4bhk", href: "/estimate/full-home", alt: "Four-bedroom home exterior with curved balconies" },
];
const services = [
  { title: "Residential Interiors", description: "Personalised homes that reflect your lifestyle.", image: "service-residential", href: "/services/interior-design", icon: HiHomeModern },
  { title: "Commercial Spaces", description: "Functional, brand-aligned work environments.", image: "service-commercial", href: "/commercial", icon: HiOutlineBuildingOffice2 },
  { title: "Architecture Design", description: "Modern, efficient and enduring structures.", image: "service-architecture", href: "/contact", icon: HiWrenchScrewdriver },
];
const offers = ["Modular kitchens", "Modular wardrobes", "Lighting", "Flooring", "Electrical work", "Civil work", "False ceilings", "Wall design and painting"];
const steps = [
  { label: "Meet a designer", icon: HiOutlineUser },
  { label: "Approve the scope", icon: HiOutlineEnvelope },
  { label: "Execution begins", icon: HiOutlinePaperAirplane },
  { label: "Final installations", icon: HiWrenchScrewdriver },
  { label: "Move in and enjoy", icon: HiTruck },
];
const faqs = [
  { question: "How much does home interior design cost?", answer: "The cost depends on the size of your home, the scope of work, and the materials you choose. Use the estimate section to tell us what you have in mind." },
  { question: "How long does it take to complete interiors?", answer: "A typical project takes around 45 days after design finalisation. Your designer will confirm the timeline based on the agreed scope." },
  { question: "Do you provide a warranty?", answer: "We offer up to a 10-year warranty on modular products and up to one year on eligible on-site services." },
  { question: "Can I customise my design?", answer: "Yes. We customise the layout, finishes, furniture and storage around your preferences, needs and budget." },
];
const gallery = [
  ["gallery-glass-house", "Glazed garden residence"], ["gallery-light-interior", "Light-filled living room"],
  ["gallery-pool-house", "Modern residence with a pool"], ["gallery-landscaped-house", "Landscaped villa"],
  ["gallery-blue-interior", "Living room with blue furnishings"], ["gallery-chandelier", "Double-height lounge"],
  ["gallery-hillside-house", "Contemporary hillside house"], ["gallery-tropical-house", "Home among tropical trees"],
  ["gallery-dining-room", "Formal dining room"],
];

const homeImage = (name: string) => `/homepage/${name}.webp`;

function Photo({ name, alt, sizes = "(max-width: 700px) 90vw, 35vw" }: { name: string; alt: string; sizes?: string }) {
  return <Image src={homeImage(name)} alt={alt} fill sizes={sizes} className={styles.photo} />;
}

export default function HomeContent() {
  return (
    <div className={styles.home}>
      <dl className={styles.stats} aria-label="Benz Architecture in numbers">
        {stats.map(([value, label]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>

      <section className={`${styles.wrap} ${styles.logosSection}`} aria-labelledby="home-partners">
        <h2 id="home-partners">Our trusted partners</h2>
        <p>Winning collaborations that produce winning designs</p>
        <ul className={styles.logos}>
          {partners.map(([name, src]) => <li key={name}><Image src={src} alt={name} fill sizes="150px" /></li>)}
        </ul>
      </section>

      <section id="budget" data-nav-tone="dark" className={`${styles.panel} ${styles.budget}`} aria-labelledby="home-budget">
        <div className={styles.wrap}>
          <h2 id="home-budget">Homes for every budget</h2>
          <p>Our interior designers work with your requirements and budget.</p>
          <OpenQuoteButton label="Get Free Quote" className={styles.gold} />
          <ul className={styles.homes}>
            {residences.map(({ title, image, href, alt }) => (
              <li key={title}>
                <Link href={href} aria-label={title === "4BHK" ? "Request a 4BHK estimate" : `Explore ${title} designs`}>
                  <Photo name={image} alt={alt} /><span>{title}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <ul className={styles.guarantees} aria-label="Our commitments">
        {guarantees.map(({ label, icon: Icon }) => <li key={label}><Icon aria-hidden="true" />{label}</li>)}
      </ul>

      <section className={`${styles.wrap} ${styles.serviceGrid}`} aria-labelledby="home-services">
        <div className={styles.intro}>
          <p className={styles.eyebrow}>Our services</p>
          <h2 id="home-services">Complete Design &amp; Build Solutions</h2>
          <p>From thoughtful planning to execution, we handle every stage of your design project.</p>
          <Link className={styles.textLink} href="/services">Explore All Services <HiArrowRight aria-hidden="true" /></Link>
        </div>
        {services.map(({ title, description, image, href, icon: Icon }) => (
          <Link className={styles.serviceCard} key={title} href={href}>
            <div className={styles.serviceImage}><Photo name={image} alt="" sizes="(max-width: 700px) 90vw, 25vw" /><span><Icon aria-hidden="true" /></span></div>
            <div className={styles.serviceCopy}><h3>{title}</h3><p>{description}</p><HiArrowRight className={styles.cardArrow} aria-hidden="true" /></div>
          </Link>
        ))}
      </section>

      <div data-nav-tone="dark" className={`${styles.panel} ${styles.offerPanel}`}>
        <Photo name="offer-background" alt="" sizes="100vw" />
        <div className={styles.wrap}>
          <section className={styles.offerGrid} aria-labelledby="home-offer">
            <div className={styles.offerLeft}><Photo name="offer-exterior" alt="Modern residence with a glazed upper level" /></div>
            <div className={styles.offerCopy}>
              <h2 id="home-offer">What we offer</h2>
              <ul>{offers.map(offer => <li key={offer}>{offer}</li>)}</ul>
              <Link className={styles.textLink} href="/services">Explore All Services <HiArrowRight aria-hidden="true" /></Link>
              <p>We plan around how you live, what you need and what you want to spend.</p>
            </div>
            <div className={styles.offerRight}><Photo name="offer-pool" alt="Contemporary villa overlooking a swimming pool" /></div>
          </section>
          <section className={styles.process} aria-labelledby="home-process">
            <div><h2 id="home-process">How it works</h2><p>From your first conversation to moving in.</p></div>
            <ol>{steps.map(({ label, icon: Icon }) => <li key={label}><span><Icon aria-hidden="true" /></span>{label}</li>)}</ol>
            <OpenQuoteButton label="Get Free Quote" className={styles.gold} />
          </section>
        </div>
      </div>

      <section className={`${styles.wrap} ${styles.projects}`} aria-labelledby="home-projects">
        <div className={styles.intro}>
          <p className={styles.eyebrow}>Our work</p>
          <h2 id="home-projects">Explore Our Projects</h2>
          <p>Explore a selection of spaces designed with attention to everyday detail.</p>
          <Link className={styles.textLink} href="/gallery">Explore All Projects <HiArrowRight aria-hidden="true" /></Link>
        </div>
        <Link href="/designs/3bhk" className={styles.projectMain}>
          <Photo name="project-bedroom" alt="Bedroom interior with warm timber and a blue headboard wall" />
          <span>3 BHK Residence, Pune <HiArrowRight aria-hidden="true" /></span>
        </Link>
        <div className={styles.projectSecondary}>
          <Link href="/services/interior-design/kitchen-interior" aria-label="Explore kitchen interiors"><Photo name="project-kitchen" alt="Green kitchen with an island and garden views" /></Link>
          <Link href="/services/interior-design/living-room" aria-label="Explore living room interiors"><Photo name="project-living" alt="Living room with neutral seating and tall windows" /></Link>
        </div>
      </section>

      <EstimateSection />

      <section className={`${styles.wrap} ${styles.faq}`} aria-labelledby="home-faq">
        <div>
          <h2 id="home-faq">Frequently Asked Questions</h2>
          {faqs.map(({ question, answer }) => <details key={question}><summary>{question}<HiChevronDown aria-hidden="true" /></summary><p>{answer}</p></details>)}
          <div className={styles.faqInset}><Photo name="faq-interior" alt="Dining interior with ornamental lighting" /></div>
        </div>
        <div className={styles.faqImage}><Photo name="faq-exterior" alt="Contemporary house with a cantilevered upper storey" /></div>
      </section>

      <section className={`${styles.wrap} ${styles.logosSection}`} aria-labelledby="home-clients">
        <h2 id="home-clients">Clients we work with</h2>
        <p>Industrial and commercial clients who have trusted us with their spaces.</p>
        <ul className={styles.logos}>
          {clients.map(([name, logo]) => <li key={logo}><Image src={homeImage(logo)} alt={name} fill sizes="170px" /></li>)}
        </ul>
      </section>

      <section className={`${styles.wrap} ${styles.contact}`} aria-labelledby="home-contact">
        <div className={styles.contactGrid}>
          <div className={styles.intro}>
            <h2 id="home-contact">Contact Us</h2>
            <p>Share your ideas and get guidance on planning, budgets and your project timeline.</p>
            <Link className={styles.textLink} href="/contact">Contact our design team <HiArrowRight aria-hidden="true" /></Link>
          </div>
          <div className={styles.quick}>
            <h3>Quick Connect</h3>
            <p>Call us for assistance or message us on WhatsApp.</p>
            <a href="tel:+919067777030"><FaPhoneAlt aria-hidden="true" /> Call Now</a>
            <a href="https://wa.me/919067777030" target="_blank" rel="noreferrer" className={styles.gold}><FaWhatsapp aria-hidden="true" /> WhatsApp Us</a>
          </div>
        </div>
      </section>

      <section className={styles.closing} aria-labelledby="home-closing">
        <h2 id="home-closing">Let&apos;s design your<br /> dream home together</h2>
        <OpenQuoteButton label="Get Free Quote" className={styles.gold} />
        <div className={styles.gallery}>
          {gallery.map(([image, alt]) => <div key={image}><Photo name={image} alt={alt} sizes="(max-width: 700px) 45vw, 20vw" /></div>)}
        </div>
      </section>
    </div>
  );
}
