import test from "node:test";
import assert from "node:assert/strict";
import { TERRAIN_HEIGHT, TERRAIN_SCALE, TERRAIN_WIDTH as W, WORLD_SEED } from "../src/config.js";
import { BRITAIN_COAST, geoToTerrain } from "../src/world/britain.js";
import { MERSEY_TIDAL_CHANNEL, restoreMerseyEstuary } from "../src/world/mersey-estuary.js";
import { makeSimplex } from "../src/world/simplex.js";

// Liverpool Bay to Runcorn, in terrain cells.
const BOX = [880, 1960, 1060, 2120];
const CELLS = W * TERRAIN_HEIGHT;
const at = ([u, v]) => Math.floor(v) * W + Math.floor(u);
const route = MERSEY_TIDAL_CHANNEL.map(point => geoToTerrain(...point));
const BAY = at([890, 1965]);
const BASIN = at(geoToTerrain(-2.836, 53.309));
const WIDNES = at(geoToTerrain(-2.759, 53.330));

// Same scanline fill as TerrainGen's outlineMask, limited to the test window rows.
function coastline() {
  const land = new Uint8Array(CELLS);
  for (const ring of BRITAIN_COAST) {
    for (let v = BOX[1] - 60; v <= BOX[3] + 60; v++) {
      const y = v + .5, xs = [];
      for (let i = 1; i < ring.length; i++) {
        const [x0, y0] = ring[i - 1], [x1, y1] = ring[i];
        if ((y0 > y) !== (y1 > y)) xs.push(x0 + (x1 - x0) * (y - y0) / (y1 - y0));
      }
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) {
        land.fill(1, v * W + Math.max(0, Math.ceil(xs[i] - .5)), v * W + Math.min(W, Math.ceil(xs[i + 1] - .5)));
      }
    }
  }
  return land;
}

// Chamfer distance and noisy shoreline as in TerrainGen's coastWithFalloff, evaluated in a padded window.
function generatedCoast(outline) {
  const [u0, v0, u1, v1] = [BOX[0] - 60, BOX[1] - 60, BOX[2] + 60, BOX[3] + 60];
  const distance = target => {
    const d = new Float64Array(CELLS).fill(0);
    for (let v = v0; v <= v1; v++) for (let u = u0; u <= u1; u++) {
      const i = v * W + u; if (Boolean(outline[i]) === target) continue;
      d[i] = Math.min(1e9, d[i - 1] + 10, d[i - W] + 10, d[i - W - 1] + 14, d[i - W + 1] + 14);
      if (u === u0 || v === v0) d[i] = 1e9;
    }
    for (let v = v1; v >= v0; v--) for (let u = u1; u >= u0; u--) {
      const i = v * W + u; if (!d[i]) continue;
      d[i] = Math.min(d[i], d[i + 1] + 10, d[i + W] + 10, d[i + W - 1] + 14, d[i + W + 1] + 14);
    }
    return d;
  };
  const noise = makeSimplex(WORLD_SEED), inland = distance(false), offshore = distance(true);
  const land = new Uint8Array(CELLS);
  for (let v = BOX[1]; v <= BOX[3]; v++) for (let u = BOX[0]; u <= BOX[2]; u++) {
    const i = v * W + u;
    land[i] = (inland[i] - offshore[i]) / (10 * TERRAIN_SCALE)
      + 1.52 * noise(u / (9 * TERRAIN_SCALE), v / (9 * TERRAIN_SCALE)) > 0 ? 1 : 0;
  }
  return land;
}

function reaches(land, from, to) {
  const seen = new Uint8Array(CELLS), queue = [from];
  seen[from] = 1;
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head];
    if (i === to) return true;
    for (const n of [i - 1, i + 1, i - W, i + W]) {
      const u = n % W, v = Math.floor(n / W);
      if (u < BOX[0] || u > BOX[2] || v < BOX[1] || v > BOX[3] || seen[n] || land[n]) continue;
      seen[n] = 1; queue.push(n);
    }
  }
  return false;
}

const outline = coastline();

test("the Mersey channel follows the mapped estuary and ends in Liverpool Bay", () => {
  let samples = 0, dry = 0;
  for (let s = 1; s < route.length; s++) for (let t = 0; t < 1; t += .02) {
    samples++;
    const [a, b] = [route[s - 1], route[s]];
    if (outline[at([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])]) dry++;
  }
  assert.ok(dry / samples < .05, `${dry}/${samples} centreline samples cross the coastline`);
  assert.equal(outline[at(route.at(-1))], 0);
  assert.ok(reaches(outline, BAY, at(route.at(-1))));
});

test("the restored narrows connect the upper estuary to the sea", () => {
  const land = generatedCoast(outline);
  const tides = restoreMerseyEstuary(land, null, null);
  assert.ok(tides && tides.tidalSea.length > 0);
  assert.ok(reaches(land, BAY, BASIN), "upper estuary basin is cut off from Liverpool Bay");
  assert.ok(reaches(land, BAY, WIDNES), "Widnes reach is cut off from Liverpool Bay");
});

test("a fully closed Liverpool neck is reopened", () => {
  const land = generatedCoast(outline);
  const [pu, pv] = geoToTerrain(-3.001, 53.406);
  for (let dv = -4; dv <= 4; dv++) for (let du = -4; du <= 4; du++) land[at([pu + du, pv + dv])] = 1;
  assert.equal(reaches(land, BAY, BASIN), false);
  restoreMerseyEstuary(land, null, null);
  assert.ok(reaches(land, BAY, BASIN));
});

test("surveyed banks above tidal level stay dry while the low channel opens", () => {
  const land = generatedCoast(outline);
  const heights = new Int16Array(CELLS).fill(-32768);
  for (let v = BOX[1]; v <= BOX[3]; v++) for (let u = BOX[0]; u <= BOX[2]; u++) {
    heights[v * W + u] = outline[v * W + u] ? 30 : 2;
  }
  const before = land.slice();
  restoreMerseyEstuary(land, heights, null);
  for (let i = 0; i < CELLS; i++) if (before[i] && !land[i]) assert.ok(heights[i] <= 16);
  assert.ok(reaches(land, BAY, BASIN));
});
