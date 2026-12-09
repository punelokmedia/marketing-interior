import { copyFile, mkdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const root = path.resolve(import.meta.dirname, "../..");
const source = path.join(root, "assets", "photographic-lighting");
const target = path.join(root, "public", "residence", "photographic-v1");
const modelsOnly = process.argv.includes("--models-only");
// Public model names change with their bytes because the folder is served as immutable.
// Keep these in step with app/components/residential-hero/residence-assets.ts.
const models = {
  exterior: ["assets/luxury-exterior/benz-residence-exterior-web.glb", "model-v2.glb"],
  interior: ["assets/luxury-interior/benz-residence-interior-web.glb", "model.glb"],
};
const maps = ["environment.hdr", "bounce.exr", "occlusion.png", "lighting.json"];
const stills = {
  exterior: "exterior/boulevard.png",
  apartment: "cutaway/apartment.png",
  living: "interior/living.png",
  kitchen: "interior/kitchen.png",
  bedroom: "interior/master.png",
  bathroom: "interior/bathroom.png",
};

// Check the full set before replacing a public asset.
for (const [view, [model]] of Object.entries(models)) {
  for (const file of [path.join(root, model), ...maps.map(name => path.join(source, view + "-bake", name))]) {
    if ((await stat(file)).size <= 0) throw new Error("Empty lighting asset: " + file);
  }
  JSON.parse(await readFile(path.join(source, view + "-bake", "lighting.json"), "utf8"));
}
if (!modelsOnly) {
  for (const image of Object.values(stills)) await sharp(path.join(source, image)).metadata();
}

for (const [view, [model, name]] of Object.entries(models)) {
  const folder = path.join(target, view);
  await mkdir(folder, { recursive: true });
  await copyFile(path.join(root, model), path.join(folder, name));
  for (const name of maps) await copyFile(path.join(source, view + "-bake", name), path.join(folder, name));
}
if (!modelsOnly) {
  const gallery = path.join(target, "stills");
  await mkdir(gallery, { recursive: true });
  for (const [name, image] of Object.entries(stills)) {
    await sharp(path.join(source, image)).webp({ quality: 88 }).toFile(path.join(gallery, name + ".webp"));
  }
}
