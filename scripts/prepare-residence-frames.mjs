import { mkdir } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const approved = "assets/lighting-previews";
const renders = process.argv[2] ?? "assets/.web-render";
const exterior = path.join(approved, "01-golden-hour-exterior.png");
const living = path.join(approved, "04-living-window-daylight.png");
const cutaway = path.join(renders, "apartment-0.png");
const shots = [
  exterior,
  ...[1, 2, 3].map(i => path.join(renders, `exterior-${i}.png`)),
  ...[0, 1, 2, 3].map(i => path.join(renders, `apartment-${i}.png`)),
  ...[0, 1, 2].map(i => path.join(renders, `living-${i}.png`)),
  living,
];

for (const [tier, width] of [["small", 630], ["large", 1500]]) {
  const folder = path.join("public/residence/cinematic-v1", tier);
  await mkdir(folder, { recursive: true });
  for (const [index, file] of shots.entries()) {
    let image = sharp(file);
    if (tier === "small" && index >= 4 && index <= 7) {
      const { width: sourceWidth, height } = await image.metadata();
      image = image.extract({ width: height, height, left: Math.round((sourceWidth - height) / 2), top: 0 });
    }
    await image.resize({ width, withoutEnlargement: true })
      .webp({ quality: tier === "large" ? 85 : 79 })
      .toFile(path.join(folder, String(index).padStart(2, "0") + ".webp"));
  }
}

for (const [name, file] of [
  ["exterior", exterior],
  ["apartment", cutaway],
  ["living", living],
  ["bedroom", path.join(approved, "03-master-daylight.png")],
]) {
  const still = sharp(file);
  if (name === "apartment") still.resize(560, 560, { fit: "cover" });
  else still.resize({ width: 1500, withoutEnlargement: true });
  await still.webp({ quality: 83 })
    .toFile(`public/walkthrough/${name}.webp`);
}


