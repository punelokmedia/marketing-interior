// Phase 10: Blender PNG masters -> responsive WebP sequence + manifest.
//
//   node scripts/build-journey-frames.mjs [masterWidth=1280]
//
// Reads  assets/journey-frames/<masterWidth>/fNNNN.png  (journey frame numbers)
// Writes public/residence/journey/{large,small}/NNNN.webp, poster.webp, manifest.json
// Only frames that exist are listed, so a partially rendered sequence still works
// (the player interpolates between whatever frames are available).
import { readdir, mkdir, readFile, writeFile, stat } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const root = path.resolve(import.meta.dirname, "..");
const masterWidth = Number(process.argv[2] ?? 1280);
const source = path.join(root, "assets", "journey-frames", String(masterWidth));
const target = path.join(root, "public", "residence", "journey");
const journey = JSON.parse(await readFile(path.join(root, "public", "residence", "camera-journey.json"), "utf8"));
const { frameStart, frameEnd } = journey;
const span = frameEnd - frameStart;

const sizes = {
  large: { width: Math.min(masterWidth, 1600), quality: 74 },
  small: { width: 720, quality: 68 },
};

const files = (await readdir(source)).filter(name => /^f\d{4}\.png$/.test(name)).sort();
if (!files.length) throw new Error(`No frames in ${source}`);
for (const tier of Object.keys(sizes)) await mkdir(path.join(target, tier), { recursive: true });

const frames = [];
let bytes = { large: 0, small: 0 };
for (const name of files) {
  const frame = Number(name.slice(1, 5));
  const id = String(frame).padStart(4, "0");
  const input = path.join(source, name);
  for (const [tier, { width, quality }] of Object.entries(sizes)) {
    const out = path.join(target, tier, `${id}.webp`);
    const fresh = await stat(out).then(o => stat(input).then(i => o.mtimeMs >= i.mtimeMs)).catch(() => false);
    if (!fresh) {
      await sharp(input).resize({ width, withoutEnlargement: true })
        .webp({ quality, smartSubsample: true, effort: 5 }).toFile(out);
    }
    bytes[tier] += (await stat(out)).size;
  }
  frames.push({ id, frame, at: Number(((frame - frameStart) / span).toFixed(5)) });
}

const first = path.join(source, files[0]);
await sharp(first).resize({ width: 1920, withoutEnlargement: true }).webp({ quality: 80 })
  .toFile(path.join(target, "poster.webp"));
const meta = await sharp(path.join(target, "large", `${frames[0].id}.webp`)).metadata();
const small = await sharp(path.join(target, "small", `${frames[0].id}.webp`)).metadata();

const manifest = {
  version: 2,
  generated: new Date().toISOString(),
  source: "assets/benz-residence-camera-journey.blend / BENZ | Phase 9 camera journey",
  fps: journey.fps,
  frameStart,
  frameEnd,
  complete: frames.length,
  sizes: {
    large: { width: meta.width, height: meta.height },
    small: { width: small.width, height: small.height },
  },
  chapters: journey.chapters,
  frames,
};
await writeFile(path.join(target, "manifest.json"), JSON.stringify(manifest));
const mb = n => (n / 1048576).toFixed(1);
console.log(`${frames.length} frames -> large ${mb(bytes.large)} MB, small ${mb(bytes.small)} MB`);
