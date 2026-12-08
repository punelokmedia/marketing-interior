import type { Metadata } from "next";
import Walkthrough from "./walkthrough";

export const metadata: Metadata = {
  title: "Residential Walkthrough",
  description: "Explore a seven-chapter residential design concept by Benz Architecture & Interiors.",
  alternates: { canonical: "/walkthrough" },
};

export default function WalkthroughPage() {
  return <Walkthrough />;
}
