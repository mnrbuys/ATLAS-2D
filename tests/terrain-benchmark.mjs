// Run once per process to measure a cold terrain build separately from Pixi.
import {readFile} from "node:fs/promises";
import {TerrainGen} from "../src/TerrainGen.js";
import {loadElevation} from "../src/world/elevation.js";
import {loadHabitat} from "../src/world/habitat.js";
const savedFetch=globalThis.fetch;
const start=performance.now();
let elevation,cover;
try{
  globalThis.fetch=async url=>new Response(await readFile(url));
  [elevation,cover]=await Promise.all([loadElevation(),loadHabitat()]);
}finally{globalThis.fetch=savedFetch;}
if(!elevation||!cover)throw Error("Missing raster data");
const loaded=performance.now();
const terrain=new TerrainGen(undefined,elevation,cover);
const built=performance.now();
console.log(JSON.stringify({node:process.version,platform:process.platform,
  samples:terrain.land.length,readAndDecodeMs:loaded-start,terrainMs:built-loaded,
  processPeakRssMiB:process.resourceUsage().maxRSS/1024}));

// Optional output for comparing revisions with the same runtime and input files.
// Hash after measuring so the scan is excluded from startup and peak RSS.
if (process.argv.includes("--fingerprint")) {
  const {createHash} = await import("node:crypto");
  for (const [name, field] of Object.entries(terrain)) {
    if (ArrayBuffer.isView(field)) console.log(name, createHash("sha256").update(field).digest("hex"));
  }
}
