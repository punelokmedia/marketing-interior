import ResidentialHero from "./components/residential-hero/residential-hero";
import FloatingContactBar from "./components/homepage/FloatingContactBar";
import HomeContent from "./components/homepage/HomeContent";

export const metadata = { alternates: { canonical: "https://benzarc.com" } };
export default function Home() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "WebSite",
          name: "Benz Architecture",
          alternateName: "BenzArc",
          url: "https://benzarc.com/",
        }) }}
      />
      <FloatingContactBar />
      <ResidentialHero />
      <HomeContent />
    </>
  );
}
