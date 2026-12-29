// Full regional integration check. Run separately from the fast unit suite.
// Use --legacy for the original saved world or --fallback for procedural land.
import assert from "node:assert/strict";
import { townLinks } from "../src/world/historical-towns.js";
import { MAP_SCALE } from "../src/config.js";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { TerrainGen } from "../src/TerrainGen.js";
import { makeShoreline } from "../src/world/shoreline.js";
import { makeWaterways } from "../src/render/waterways.js";
import { makeRoadNetwork } from "../src/world/roads.js";
import { configureInfrastructure } from "../src/world/infrastructure.js";
import { RoadManager } from "../src/systems/RoadManager.js";
import { FieldManager } from "../src/systems/FieldManager.js";
import { BuildingManager } from "../src/systems/BuildingManager.js";
import { foundTowns } from "../src/systems/village-sites.js";
import { legacyPlaces, places as expanded } from "../src/world/geography.js";
import { unproject } from "../src/world/grid.js";
function raster(name, Type) {
  const bytes = gunzipSync(readFileSync(new URL("../assets/britain-"+name+".bin.gz", import.meta.url)));
  return new Type(bytes.buffer, bytes.byteOffset + 8, (bytes.length-8)/Type.BYTES_PER_ELEMENT);
}
const legacy = process.argv.includes("--legacy");
const places = legacy ? legacyPlaces : expanded;
console.time("terrain");
const terrain = process.argv.includes("--fallback") ? new TerrainGen() : new TerrainGen(undefined,raster("elevation",Int16Array),raster("habitat",Uint8Array));
const shoreline = makeShoreline(terrain), water = makeWaterways(terrain,shoreline);
console.timeEnd("terrain");
console.time("roads");
const roads = makeRoadNetwork(terrain,water,legacy);
console.timeEnd("roads");
console.log(roads.length, "links");
assert.equal(roads.length,legacy ? 10 : townLinks.length);
const anchors = new Map();
for (const {from,to,points,hours} of roads) {
  assert.ok(hours > 0 && Number.isFinite(hours));
  for (const [id,point] of [[from,points[0]],[to,points.at(-1)]]) {
    if (anchors.has(id)) assert.deepEqual(point,anchors.get(id),id);
    anchors.set(id,point);
  }
}
const fields=new FieldManager(terrain,60), buildings=new BuildingManager(terrain,fields,60), manager=new RoadManager();
fields.setBuildingOverlap(rect=>buildings.overlaps(rect));
console.time("infrastructure");
const {roadLayer,landObstacles}=configureInfrastructure(terrain,shoreline,water,roads,fields,buildings,manager);
manager.addEventListener("roadplaced",({detail:{prepared}})=>{roadLayer.add(prepared);fields.setObstacles(landObstacles);});
console.timeEnd("infrastructure");
console.time("towns");
const towns=foundTowns(buildings,manager,roads,places);
console.timeEnd("towns");
const locations = places.filter(p => !p.region && !p.viewpoint);
assert.equal(towns.length,locations.length);
const metresPerTile = 111200 / (83.95690458 * MAP_SCALE);
let furthest = 0;
for (const place of locations) {
  const t = towns.find(t => t.name === place.name);
  assert.ok(t?.sites.length,place.id);
  assert.ok(t.sites.every(b => b.npcTown === t.name && b.completion === 100),place.id);
  assert.ok(fields.fields.some(f => f.npcTown === t.name),place.id);
  assert.deepEqual([t.u,t.v],unproject(...anchors.get(place.id)),place.id);
  const [u,v] = unproject(place.x,place.y);
  const metres = Math.hypot(t.u-u,t.v-v)*metresPerTile;
  assert.ok(metres < 1000,place.id+" is "+metres+" m from its anchor");
  furthest = Math.max(furthest,metres);
}
console.log({towns:towns.length, buildings:buildings.buildings.length, fields:fields.fields.length,
  sections:manager.sections.size, maxOffsetMetres:Math.round(furthest)});
