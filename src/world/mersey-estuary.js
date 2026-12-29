import { TERRAIN_WIDTH as W } from "../config.js";
import { clamp } from "../math.js";
import { geoToTerrain } from "./britain.js";
import { hasElevation } from "./elevation.js";
import { Cover } from "./habitat.js";

// The Mersey reaches Liverpool Bay through a narrow neck between Liverpool and
// Birkenhead that can disappear between coastline samples, leaving the upper
// estuary landlocked. Connect it to the bay along the mapped tidal channel.
// Vertices follow the midline of the atlas coastline's own inlet.
export const MERSEY_TIDAL_CHANNEL = [
  [-2.732, 53.342], // Runcorn Gap
  [-2.759, 53.330], // Widnes reach
  [-2.795, 53.313], // Hale
  [-2.836, 53.309], // upper estuary basin
  [-2.887, 53.316], // Eastham / Speke
  [-2.932, 53.336], // Garston / Bromborough
  [-2.962, 53.365], // Dingle / Rock Ferry
  [-2.987, 53.390], // Tranmere
  [-3.001, 53.406], // Pier Head / Seacombe narrows
  [-3.017, 53.424], // Seaforth / New Brighton
  [-3.038, 53.441], // Crosby Channel
  [-3.078, 53.460], // Queen's Channel
  [-3.125, 53.472], // Liverpool Bay
];

const channel = MERSEY_TIDAL_CHANNEL.map(point => geoToTerrain(...point));
const segments = channel.slice(1).map(([x, y], i) => {
  const [u, v] = channel[i];
  return [u, v, x - u, y - v];
});
const adjacent = [-1, 1, -W, W];

export function restoreMerseyEstuary(land, heights, cover) {
  const east = channel.map(([u]) => u);
  const south = channel.map(([, v]) => v);
  const radius = 6;
  const candidates = new Set(), suppressed = new Set();
  for (let v = Math.floor(Math.min(...south) - radius); v <= Math.ceil(Math.max(...south) + radius); v++) {
    for (let u = Math.floor(Math.min(...east) - radius); u <= Math.ceil(Math.max(...east) + radius); u++) {
      const distance = Math.min(...segments.map(([x, y, dx, dy]) => {
        const a = u + .5 - x, b = v + .5 - y;
        const t = clamp((a * dx + b * dy) / (dx * dx + dy * dy), 0, 1);
        return Math.hypot(a - dx * t, b - dy * t);
      }));
      if (distance > radius) continue;
      const index = v * W + u;
      const low = !hasElevation(heights, index) || heights[index] <= 16;
      if (low) suppressed.add(index);
      // Keep the observed banks; open only the narrow core where coastline
      // sampling or a mixed survey pixel has closed the channel.
      if (!land[index] || low && (cover?.[index] === Cover.WATER || distance < 1.15)) candidates.add(index);
    }
  }

  const [u, v] = channel.at(-1).map(Math.floor);
  const outlet = v * W + u;
  if (land[outlet] || !candidates.delete(outlet)) return null;
  const tidalSea = [outlet];
  for (let head = 0; head < tidalSea.length; head++) {
    const index = tidalSea[head];
    land[index] = 0;
    for (const offset of adjacent) {
      const next = index + offset;
      if (candidates.delete(next)) tidalSea.push(next);
    }
  }
  return {tidalSea, suppressed};
}
