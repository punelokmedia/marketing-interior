// Builds the browser daylight from one HDRI: a sun-free lighting map, the sun as a
// directional light, per-scene lighting profiles and a display panorama.
// Usage: node scripts/blender/publish-daylight-lighting.mjs [--azimuth 212]
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import * as THREE from "three";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";

const root = path.resolve(import.meta.dirname, "../..");
const source = path.join(root, "assets/hdri/kloofendal_48d_partly_cloudy/kloofendal_48d_partly_cloudy_4k.hdr");
const target = path.join(root, "public/residence/daylight-v1");
const previous = path.join(root, "public/residence/photographic-v1");
const argument = (name, fallback) => {
  const index = process.argv.indexOf(name);
  return index < 0 ? fallback : Number(process.argv[index + 1]);
};
// Compass bearing of the sun, clockwise from north (Blender +Y). From the south-east
// hero camera, a south-south-west sun lights the balcony facade at a raking angle and
// leaves the east facade in soft shade.
const sunAzimuth = argument("--azimuth", 212);
// Display exposure of the panorama, matched to the exterior profile below.
const profiles = {
  exterior: { exposureEv: argument("--exterior-ev", .55), environmentIntensity: 1, sunScale: 1 },
  interior: { exposureEv: argument("--interior-ev", .95), environmentIntensity: 1, sunScale: 1 },
};

const hdr = new HDRLoader().setDataType(THREE.FloatType).parse((await readFile(source)).buffer);
const { width, height, data } = hdr;
const pixel = (x, y) => (y * width + x) * 4;
// HDRLoader keeps the file's top-down rows; texture v runs bottom-up.
const latitude = y => (.5 - (y + .5) / height) * Math.PI;
const longitude = x => ((x + .5) / width - .5) * Math.PI * 2;
const luma = (i, values = data) => .2126 * values[i] + .7152 * values[i + 1] + .0722 * values[i + 2];

let peak = 0, sunX = 0, sunY = 0;
for (let y = 0; y < height / 2; y++) for (let x = 0; x < width; x++) {
  const value = luma(pixel(x, y));
  if (value > peak) { peak = value; sunX = x; sunY = y; }
}
// Centroid of the bright core gives a steadier direction than the single peak pixel.
let weight = 0, cx = 0, cy = 0, cz = 0;
for (let y = Math.max(0, sunY - 40); y < Math.min(height, sunY + 40); y++) {
  for (let x = sunX - 40; x < sunX + 40; x++) {
    const wrapped = (x + width) % width;
    const value = luma(pixel(wrapped, y));
    if (value < peak * .25) continue;
    const lat = latitude(y), lon = longitude(wrapped);
    cx += value * Math.cos(lat) * Math.cos(lon);
    cy += value * Math.sin(lat);
    cz += value * Math.cos(lat) * Math.sin(lon);
    weight += value;
  }
}
const sunLat = Math.atan2(cy, Math.hypot(cx, cz));
const sunLon = Math.atan2(cz, cx);

// Remove the solar lobe from the lighting map: the directional light carries it, and in
// the prefiltered map it would add a second, blurred highlight.
const samples = [];
for (let i = 0; i < data.length; i += 4 * 97) samples.push(luma(i));
samples.sort((a, b) => a - b);
const cap = Math.max(samples[Math.floor(samples.length * .998)] * 1.8, peak * .007);
const ambient = new Float32Array(data);
const sun = [0, 0, 0];
const lobe = Math.cos(.052);
const sinSun = Math.sin(sunLat), cosSun = Math.cos(sunLat);
for (let y = 0; y < height; y++) {
  const lat = latitude(y);
  const solidAngle = Math.cos(lat) * (Math.PI * 2 / width) * (Math.PI / height);
  for (let x = 0; x < width; x++) {
    const between = Math.sin(lat) * sinSun + Math.cos(lat) * cosSun * Math.cos(longitude(x) - sunLon);
    if (between < lobe) continue;
    const i = pixel(x, y);
    const value = luma(i);
    if (value <= cap) continue;
    const scale = cap / value;
    for (let c = 0; c < 3; c++) {
      sun[c] += data[i + c] * (1 - scale) * solidAngle;
      ambient[i + c] *= scale;
    }
  }
}

// Horizontal irradiance from the sky alone, for the log.
let sky = 0;
for (let y = 0; y < height / 2; y++) {
  const lat = latitude(y);
  const solidAngle = Math.cos(lat) * (Math.PI * 2 / width) * (Math.PI / height);
  for (let x = 0; x < width; x++) sky += luma(pixel(x, y), ambient) * Math.sin(lat) * solidAngle;
}

// Three.js turns the map by environmentRotation.y: a texel at longitude L appears at
// world azimuth atan2(z, x) = L - yaw. A compass bearing B lies at atan2(z, x) = B - 90°.
const worldAzimuth = THREE.MathUtils.degToRad(sunAzimuth - 90);
const environmentYaw = sunLon - worldAzimuth;
const sunDirection = [Math.cos(sunLat) * Math.cos(worldAzimuth), Math.sin(sunLat), Math.cos(sunLat) * Math.sin(worldAzimuth)];
const sunPeak = Math.max(...sun);

function writeRgbe(values, w, h) {
  const header = Buffer.from(`#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${h} +X ${w}\n`, "ascii");
  const body = Buffer.alloc(w * h * 4);
  for (let p = 0; p < w * h; p++) {
    const r = values[p * 4], g = values[p * 4 + 1], b = values[p * 4 + 2];
    const v = Math.max(r, g, b);
    if (v < 1e-32) continue;
    const exponent = Math.floor(Math.log2(v)) + 1;
    const scale = 256 / 2 ** exponent;
    body[p * 4] = Math.min(255, Math.floor(r * scale));
    body[p * 4 + 1] = Math.min(255, Math.floor(g * scale));
    body[p * 4 + 2] = Math.min(255, Math.floor(b * scale));
    body[p * 4 + 3] = exponent + 128;
  }
  return Buffer.concat([header, body]);
}

function downsample(values, factor) {
  const w = width / factor, h = height / factor;
  const out = new Float32Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = (y * w + x) * 4;
    for (let dy = 0; dy < factor; dy++) for (let dx = 0; dx < factor; dx++) {
      const i = pixel(x * factor + dx, y * factor + dy);
      for (let c = 0; c < 3; c++) out[o + c] += values[i + c] / (factor * factor);
    }
    out[o + 3] = 1;
  }
  return out;
}

// Three.js AgXToneMapping followed by the sRGB transfer, for a panorama drawn without
// tone mapping that matches the rendered scene at the exterior exposure. The shader
// declares its matrices by column; these are the same matrices written row by row.
const toRec2020 = [.6274, .3293, .0433, .0691, .9195, .0113, .0164, .0880, .8956];
const inset = [.856627153315983, .0951212405381588, .0482516061458583, .137318972929847, .761241990602591, .101439036467562, .11189821299995, .0767994186031903, .811302368396859];
const outset = [1.1271005818144368, -.11060664309660323, -.016493938717834573, -.1413297634984383, 1.157823702216272, -.016493938717834257, -.14132976349843826, -.11060664309660294, 1.2519364065950405];
const toSrgbLinear = [1.6605, -.5876, -.0728, -.1246, 1.1329, -.0083, -.0182, -.1006, 1.1187];
const multiply = (m, v) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
const minEv = -12.47393, maxEv = 4.026069;
const contrast = x => {
  const x2 = x * x, x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + .4298 * x2 + .1191 * x - .00232;
};
const encode = v => v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055;
function agx(rgb, exposure) {
  let color = multiply(inset, multiply(toRec2020, rgb.map(v => v * exposure)));
  color = color.map(v => contrast(Math.min(1, Math.max(0, (Math.log2(Math.max(v, 1e-10)) - minEv) / (maxEv - minEv)))));
  color = multiply(toSrgbLinear, multiply(outset, color).map(v => Math.max(0, v) ** 2.2));
  return color.map(v => Math.round(255 * encode(Math.min(1, Math.max(0, v)))));
}

const exposure = 2 ** (profiles.exterior.exposureEv - .24);
const display = Buffer.alloc(width * height * 3);
for (let p = 0; p < width * height; p++) {
  const [r, g, b] = agx([data[p * 4], data[p * 4 + 1], data[p * 4 + 2]], exposure);
  display[p * 3] = r; display[p * 3 + 1] = g; display[p * 3 + 2] = b;
}

await mkdir(target, { recursive: true });
await writeFile(path.join(target, "environment.hdr"), writeRgbe(downsample(ambient, 4), width / 4, height / 4));
const panorama = sharp(display, { raw: { width, height, channels: 3 } });
await panorama.clone().webp({ quality: 84, effort: 5 }).toFile(path.join(target, "sky-4096.webp"));
await panorama.clone().resize(2048, 1024).webp({ quality: 84, effort: 5 }).toFile(path.join(target, "sky-2048.webp"));

for (const [scene, settings] of Object.entries(profiles)) {
  const folder = path.join(target, scene);
  await mkdir(folder, { recursive: true });
  const bake = JSON.parse(await readFile(path.join(previous, scene, "lighting.json"), "utf8"));
  const profile = {
    environmentIntensity: settings.environmentIntensity,
    environmentYaw: environmentYaw,
    exposureEv: settings.exposureEv,
    sunDirection,
    sunColor: sun.map(value => value / sunPeak),
    sunIntensity: sunPeak * settings.sunScale,
    rectangle: bake.rectangle,
    heightRange: bake.heightRange,
  };
  await writeFile(path.join(folder, "lighting.json"), JSON.stringify(profile, null, 2) + "\n");
  for (const name of ["bounce.exr", "occlusion.png"]) await copyFile(path.join(previous, scene, name), path.join(folder, name));
}

console.log(JSON.stringify({
  size: [width, height],
  sun: { elevationDeg: +THREE.MathUtils.radToDeg(sunLat).toFixed(2), sourceLongitudeDeg: +THREE.MathUtils.radToDeg(sunLon).toFixed(2), azimuth: sunAzimuth, peak, cap },
  sunIrradiance: sun.map(v => +v.toFixed(3)),
  skyHorizontalIrradiance: +sky.toFixed(3),
  sunHorizontalShare: +(sunPeak * Math.sin(sunLat) / (sunPeak * Math.sin(sunLat) + sky)).toFixed(3),
  environmentYaw: +environmentYaw.toFixed(4),
  sunDirection: sunDirection.map(v => +v.toFixed(4)),
}, null, 1));
