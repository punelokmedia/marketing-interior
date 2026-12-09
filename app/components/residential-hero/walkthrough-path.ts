export const chapters = [
  [0, "The residence"], [.075, "The approach"], [.17, "Entrance and lobby"],
  [.385, "Apartment entrance"], [.46, "Living room"], [.545, "Dining area"],
  [.622, "Kitchen"], [.687, "Bedroom corridor"], [.765, "Master bedroom"], [.91, "Balcony"],
] as const;

export const arrival = { lower: .39, upper: 29.06, boarding: .275, departure: .302, landing: .366, exit: .391 };
export const chapterAt = (progress: number) =>
  chapters.reduce((stage, [start], index) => progress >= start ? index : stage, 0);

// Elapsed scroll, Blender position in metres, unwrapped bearing (north = 0 degrees), pitch.
export const cameraMarks = [
  [0, 22, -45, 1.64, -26, 17],
  [.065, 13, -35, 1.64, -19, 18],
  [.109, 3.4, -24, 1.64, -19, 11],
  [.143, 0, -14.2, 1.65, 0, 3],
  [.163, 0, -11.1, 1.99, 2, 3],
  [.184, 0, -7.2, 1.99, 4, 1],
  [.205, 0, -4.85, 1.99, 30, -2],
  [.225, 0, -2.92, 1.99, 18, -1],
  [.243, 0, -.72, 1.99, 0, 0],
  [.259, 0, 1.1, 1.99, 0, 0],
  [.275, 0, 2.16, 1.99, 40, 0],
  [.302, 0, 2.16, 1.99, 90, 0],
  [.366, 0, 2.16, 30.66, 90, 0],
  [.383, 0, 2.16, 30.66, 90, 0],
  [.403, 1.48, 2.16, 30.66, 90, -1],
  [.424, 2.48, 2.15, 30.66, 118, -1],
  [.449, 5.82, 1.68, 30.66, 171, -2],
  [.476, 6.37, -.47, 30.66, 208, -7],
  [.505, 6.27, -3.92, 30.66, 250, -8],
  [.526, 6.28, -4.23, 30.66, 323, -5],
  [.545, 6.38, -3.38, 30.66, 390, -4],
  [.573, 6.63, -1.02, 30.66, 408, -9],
  [.591, 6.49, .75, 30.66, 435, -8],
  [.608, 5.45, 1.76, 30.66, 350, -7],
  [.633, 3.18, 1.65, 30.66, 264, -9],
  [.656, 3.16, .55, 30.66, 210, -8],
  [.676, 3.21, 1.82, 30.66, 305, -3],
  [.699, 5.48, 1.88, 30.66, 372, 0],
  [.724, 5.73, 1.85, 30.66, 413, -1],
  [.745, 7.03, 1.75, 30.66, 380, -1],
  [.766, 7.02, 2.82, 30.66, 389, -3],
  [.793, 7.11, 3.86, 30.66, 418, -9],
  [.818, 7.08, 3.56, 30.66, 524, -1],
  [.843, 7.01, 1.55, 30.66, 544, 0],
  [.871, 6.45, -1.9, 30.66, 540, 0],
  [.904, 6.66, -5.49, 30.66, 540, 0],
  [.931, 6.68, -7.24, 30.66, 531, -1],
  [.962, 6.79, -7.73, 30.66, 486, -12],
  [1, 7.4, -7.78, 30.66, 452, -19],
] as const;

export function ease(from: number, to: number, progress: number) {
  const t = Math.max(0, Math.min(1, (progress - from) / (to - from)));
  return t * t * t * (10 + t * (-15 + 6 * t));
}

// A shape-preserving cubic Hermite spline keeps the door coordinates inside
// the authored corridor, with a shared tangent at each mark in either direction.
export function sampleCamera(progress: number) {
  const p = Math.max(0, Math.min(1, progress));
  const right = cameraMarks.findIndex(([time]) => time > p);
  const i = right < 0 ? cameraMarks.length - 2 : Math.max(0, right - 1);
  const left = cameraMarks[i];
  const next = cameraMarks[i + 1];
  const duration = next[0] - left[0];
  const t = (p - left[0]) / duration;
  function tangent(index: number, axis: number) {
    if (!index || index === cameraMarks.length - 1) return 0;
    const a = cameraMarks[index - 1], b = cameraMarks[index], c = cameraMarks[index + 1];
    const before = b[0] - a[0], after = c[0] - b[0];
    const u = (b[axis] - a[axis]) / before, v = (c[axis] - b[axis]) / after;
    if (u * v <= 0) return 0;
    return 3 * (before + after) / ((before + 2 * after) / u + (2 * before + after) / v);
  }
  return [1, 2, 3, 4, 5].map(axis =>
    (2 * t ** 3 - 3 * t ** 2 + 1) * left[axis] +
    (t ** 3 - 2 * t ** 2 + t) * duration * tangent(i, axis) +
    (-2 * t ** 3 + 3 * t ** 2) * next[axis] +
    (t ** 3 - t ** 2) * duration * tangent(i + 1, axis));
}

