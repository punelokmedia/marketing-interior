export type Point = [number, number, number];

export type ModelAsset = {
  src: string;
  environment?: string;
  camera: { at: number; position: Point; target: Point; fov?: number }[];
};

export type WalkthroughAssets = {
  model?: ModelAsset;
  film?: { src: string; start?: number; end?: number };
};

export const assets: WalkthroughAssets = {};
const photographicStills = "/residence/photographic-v1/stills";

export const chapters = [
  {
    id: "exterior",
    label: "Exterior",
    title: "A residence in seven views",
    copy: "A Benz Architecture & Interiors concept, from the street to the spaces within.",
    image: `${photographicStills}/exterior.webp`,
    position: "56% center",
  },
  {
    id: "apartment",
    label: "Apartment",
    title: "Inside the apartment",
    copy: "From above, see how the living spaces connect and where the plan makes room for privacy.",
    image: `${photographicStills}/apartment.webp`,
    position: "center",
  },
  {
    id: "living",
    label: "Living room",
    title: "Living room",
    copy: "Daylight filters through full-height curtains, softening the wood, stone and upholstery.",
    image: `${photographicStills}/living.webp`,
    position: "center",
  },
  {
    id: "kitchen",
    label: "Kitchen & dining",
    title: "Kitchen & dining",
    copy: "Stone worktops, integrated cabinetry and pendant lighting frame the places where people gather.",
    image: `${photographicStills}/kitchen.webp`,
    position: "center",
  },
  {
    id: "bedroom",
    label: "Master bedroom",
    title: "Master bedroom",
    copy: "Layered bedding, textured walls and warm bedside lighting set a quieter pace.",
    image: `${photographicStills}/bedroom.webp`,
    position: "center",
  },
  {
    id: "bathroom",
    label: "Bathroom",
    title: "Bathroom",
    copy: "Honed stone and clear glass carry soft light from the vanity to the shower.",
    image: `${photographicStills}/bathroom.webp`,
    position: "55% center",
  },
  {
    id: "consultation",
    label: "Consultation",
    title: "Design your home with Benz",
    copy: "Tell us about your site, your plans and how you want to live.",
    image: "/walkthrough/consultation.webp",
    position: "center",
  },
];
