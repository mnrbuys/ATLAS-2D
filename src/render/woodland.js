import { Biome, WOODLAND_BIOMES } from "../config.js";
import { clamp, fade, mix } from "../math.js";

// Sample the finer world-tile biome centres, not the underlying terrain
// raster's cell faces. Warp the sampling point on the existing clump noise
// so the woodland margin meanders; the actual land/water checks stay put.
export function woodlandSample(terrain, u, v, broad, fine, seed, out) {
  const x = u - .5 + broad * 1.8 + fine * .75;
  const y = v - .5 - broad * 1.4 + fine * .85;
  const i = Math.floor(x), j = Math.floor(y);
  const a = x - i, b = y - j;
  const p = terrain.biomeAt(i, j), q = terrain.biomeAt(i + 1, j);
  const r = terrain.biomeAt(i, j + 1), s = terrain.biomeAt(i + 1, j + 1);
  const wp = WOODLAND_BIOMES.has(p) ? (1-a)*(1-b) : 0;
  const wq = WOODLAND_BIOMES.has(q) ? a*(1-b) : 0;
  const wr = WOODLAND_BIOMES.has(r) ? (1-a)*b : 0;
  const ws = WOODLAND_BIOMES.has(s) ? a*b : 0;
  const cover = wp + wq + wr + ws;
  const pick = seed * cover;
  out.cover = clamp(cover, 0, 1);
  out.biome = !cover ? null : pick < wp ? p : pick < wp+wq ? q : pick < wp+wq+wr ? r : s;
  return out;
}

export function woodlandStructure(cover, broad, fine, riparian, exposure, limit, out) {
  // Glades occupy patches rather than removing regularly spaced trees.
  const glade = fade(clamp((-broad - .12) * 2.8, 0, 1));
  const canopy = clamp(cover * .82 + broad * .34 + fine * .30 + riparian + exposure - cover * glade * .48, 0, limit);
  const edge = fade(clamp(1 - Math.abs(cover - .48) / .48, 0, 1));
  out.canopy = canopy;
  out.edge = edge;
  out.glade = glade;
  return out;
}

// Age cohorts share a local disturbance/succession cue, with independent
// variation per stem. Young growth dominates broken margins and glades.
export function standAge(seed, cover, glade, fine) {
  return clamp(mix(seed, seed * .67, (1-cover) * .55 + glade*.35) + fine*.12, 0, .9999);
}

// Floor vegetation is static, uses the same candidate grid as woody plants,
// and deliberately leaves bare/leaf-litter gaps under closed canopy.
export function forestFloorKind(biome, moisture, seed, season) {
  if (seed > .93) return "deadwood";
  if (biome === Biome.PINEWOOD || biome === Biome.UPLAND_BIRCH) return seed < .46 ? "bilberry" : "fern";
  if (season === "spring" && biome !== Biome.WET_WOODLAND && seed < .46) return "bluebell";
  return moisture > .61 || biome === Biome.WET_WOODLAND || seed < .48 ? "fern" : "bracken";
}
