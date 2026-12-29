import { project, projectTerrain } from "./grid.js";
import { TERRAIN_WIDTH as W } from "../config.js";
import { SHORE_UNITS } from "./water-material.js";
import { DEPTH } from "../systems/harbour.js";

// Reuse the survey which drives the legend. A reach's tier already includes
// every downstream bottleneck. Uncharted water can support a deck but no trip.
export function makeWaterProbe(terrain, waterways, routes = []) {
  const reaches = new Map(), lakes = new Map(), approaches = new Map(), indexed = new Set();
  for (const route of routes) {
    for (const reach of route.reaches) reaches.set(reach.i, {reach, name: route.name});
    if (route.approach) approaches.set(route.reaches[0], route.approach.points);
    for (const basin of route.lakes ?? []) {
      if (indexed.has(basin)) continue;
      indexed.add(basin);
      for (const cell of basin.cells.values()) if (cell.tier) lakes.set(cell.i, cell);
    }
  }
  const sample = {};
  function sound(u, v) {
    const index = terrain.index(Math.floor(u), Math.floor(v));
    if (index < 0) return {depth: DEPTH.UNUSABLE};
    waterways.sampleSurface(...project(u, v), sample);
    if (sample.edge >= 0) return {depth: DEPTH.LAND};
    if (sample.channel) {
      const entry = reaches.get(sample.reachIndex);
      return {depth: entry?.reach.tier ?? DEPTH.SHALLOW, ...entry};
    }
    if (sample.fresh) {
      const cell = lakes.get(index);
      return {depth: cell?.tier ?? DEPTH.SHALLOW, name: cell?.river, cell};
    }
    const offshore = -sample.edge / SHORE_UNITS;
    const depth = offshore < .35 ? DEPTH.SHALLOW
      : offshore < 1.2 || sample.tide > .65 || terrain.estuary[index] ? DEPTH.MEDIUM : DEPTH.DEEP;
    return {depth, name: "Coast"};
  }
  const probe = (u, v) => sound(u, v).depth;
  probe.passage = (u, v) => sound(u, v).name;
  // Build only on departure or reload. Keep survey nodes out of save files.
  probe.course = origin => {
    const start = project(...origin);
    const path = [start];
    let {reach, cell} = sound(...origin);
    while (cell) {
      path.push(projectTerrain(cell.i % W + .5, Math.floor(cell.i / W) + .5));
      if (cell.exit == null) {
        reach = reaches.get(cell.i)?.reach;
        break;
      }
      cell = lakes.get(cell.exit);
    }
    if (!reach) {
      // The maritime leg is off-map. Show the ship putting out into open
      // water along the clearest local approach, never across the beach.
      let best = [];
      for (let i = 0; i < 16; i++) {
        const ray = [], angle = i * Math.PI / 8;
        for (let d = 1; d <= 160; d++) {
          const point = [start[0]+d*Math.cos(angle), start[1]+d*Math.sin(angle)];
          waterways.sampleSurface(...point, sample);
          if (sample.edge >= 0 || sample.fresh || sample.channel) break;
          ray.push(point);
        }
        if (ray.length > best.length) best = ray;
      }
      if (best.length) path.push(best.at(-1));
      return path;
    }
    // Join the ribbon near the berth, then follow it downstream, including
    // the main stem beyond a tributary and any surveyed tidal approach.
    const distance = p => Math.hypot(p.x-start[0], p.y-start[1]);
    let nearest = 0;
    for (let i = 1; i < reach.points.length; i++)
      if (distance(reach.points[i]) < distance(reach.points[nearest])) nearest = i;
    for (let node = reach; node; node = node.below) {
      for (const p of node.points.slice(nearest)) path.push([p.x, p.y]);
      nearest = 1;
      for (const p of approaches.get(node) ?? []) path.push([p.x, p.y]);
    }
    return path;
  };
  return probe;
}
