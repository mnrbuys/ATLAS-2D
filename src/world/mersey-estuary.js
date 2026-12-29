import { geoToTerrain } from './britain.js';
import { TERRAIN_WIDTH, TERRAIN_HEIGHT } from '../config.js';

/*
 * The Mersey reaches the sea through a narrow (~1 km) neck between Liverpool
 * and Birkenhead. At terrain resolution the coastline sampling closes that
 * neck, leaving the wide upper estuary as an enclosed lake so the river never
 * drains to Liverpool Bay. Re-open a tidal channel along the real ship channel,
 * following the same approach as the Clyde restoration.
 */
export const MERSEY_ESTUARY_CHANNEL = [
  [-2.735, 53.344], // Runcorn Gap
  [-2.790, 53.330], // Hale Point
  [-2.850, 53.335], // upper estuary basin
  [-2.905, 53.345], // Garston
  [-2.950, 53.360], // Otterspool / Eastham channel
  [-2.985, 53.385], // Dingle / Tranmere
  [-3.005, 53.405], // Pier Head / Seacombe narrows
  [-3.030, 53.432], // Seaforth / New Brighton
  [-3.065, 53.455], // Crosby Channel
  [-3.120, 53.470], // Liverpool Bay
];

const CHANNEL_RADIUS = 1.15;
const LOW_TIDAL_ELEVATION = 16;

function sampleChannel() {
  const pts = MERSEY_ESTUARY_CHANNEL.map(([lon, lat]) => geoToTerrain(lon, lat));
  const samples = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) * 9));
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      samples.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
  }
  samples.push(pts[pts.length - 1]);
  return samples;
}

export function restoreMerseyEstuary(land, heights = null, cover = null, waterCover = -1) {
  const W = TERRAIN_WIDTH;
  const H = TERRAIN_HEIGHT;
  const samples = sampleChannel();
  const candidate = new Uint8Array(W * H);
  const r = Math.ceil(CHANNEL_RADIUS);

  for (const p of samples) {
    const cx = Math.round(p.x);
    const cy = Math.round(p.y);
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        if (Math.hypot(x - p.x, y - p.y) > CHANNEL_RADIUS) continue;
        const i = y * W + x;
        const isWater = !land[i] || (cover && cover[i] === waterCover);
        const low = !heights || heights[i] <= LOW_TIDAL_ELEVATION;
        if (isWater || low) candidate[i] = 1;
      }
    }
  }

  // Flood from the seaward outlet so only a channel connected to the bay opens.
  const outlet = samples[samples.length - 1];
  const ox = Math.round(outlet.x);
  const oy = Math.round(outlet.y);
  const tidal = [];
  const suppressed = new Set();
  if (ox < 0 || oy < 0 || ox >= W || oy >= H) return { tidal, suppressed };
  const start = oy * W + ox;
  candidate[start] = 1;
  const seen = new Uint8Array(W * H);
  const queue = [start];
  seen[start] = 1;
  while (queue.length) {
    const i = queue.pop();
    const x = i % W;
    const y = (i / W) | 0;
    if (land[i]) {
      land[i] = 0;
      suppressed.add(i);
    }
    tidal.push(i);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const n = ny * W + nx;
        if (seen[n] || !candidate[n]) continue;
        seen[n] = 1;
        queue.push(n);
      }
    }
  }
  return { tidal, suppressed };
}
