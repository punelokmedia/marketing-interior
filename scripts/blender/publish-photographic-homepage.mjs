import { copyFile, mkdir } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const assets = path.resolve(import.meta.dirname, "../../assets/photographic-lighting");
const output = path.resolve(import.meta.dirname, "../../public/residence/cinematic-v2");
const sequence = [
  "homepage/00.png",
  "homepage/01.png", "homepage/02.png", "homepage/03.png",
  "cutaway/apartment.png",
  "homepage/05.png", "homepage/06.png", "homepage/07.png",
  "homepage/08.png", "homepage/09.png", "homepage/10.png",
  "interior/living.png",
];
const sources = sequence.map(file => path.join(assets, file));
const finishes = path.join(assets, "homepage/finishes.png");

// Check the complete set before publishing the versioned sequence.
const metadata = await Promise.all(sources.map(file => sharp(file).metadata()));
await sharp(finishes).metadata();
for (const tier of ["large", "small"]) {
  const directory = path.join(output, tier);
  await mkdir(directory, { recursive: true });
  for (const [index, source] of sources.entries()) {
    let frame = sharp(source);
    if (tier === "small" && index >= 4 && index <= 7) {
      const { width, height } = metadata[index];
      frame = frame.extract({ left: Math.round((width - height) / 2), top: 0, width: height, height });
    }
    await frame.resize({ width: tier === "large" ? 1500 : 630, withoutEnlargement: true })
      .webp({ quality: tier === "large" ? 89 : 82 })
      .toFile(path.join(directory, String(index).padStart(2, "0") + ".webp"));
  }
}
await copyFile(path.join(output, "large", "00.webp"), path.join(output, "poster.webp"));
await sharp(finishes).webp({ quality: 89 }).toFile(path.join(output, "finishes.webp"));
