// Geographic vegetation benchmark. The default uses no-op Canvas calls to
// measure CPU placement and artwork submission. Optional native Canvas 2D
// rasterizes previews; it still does not measure Pixi/GPU FPS.
import assert from "node:assert/strict";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { performance } from "node:perf_hooks";
import { TerrainGen } from "../src/TerrainGen.js";
import { loadElevation } from "../src/world/elevation.js";
import { loadHabitat } from "../src/world/habitat.js";
import { makeShoreline } from "../src/world/shoreline.js";
import { makeWaterways } from "../src/render/waterways.js";
import { makeVegetationPainter } from "../src/render/vegetation.js";
import { makeGroundPainter } from "../src/render/ground.js";
import { makeGrassPainter } from "../src/render/grass-cover.js";
import * as foliage from "../src/render/foliage-sprites.js";
import { places } from "../src/world/geography.js";
import { projectTerrain, unprojectTerrain } from "../src/world/grid.js";
import { Biome, TERRAIN_WIDTH, WOODLAND_BIOMES } from "../src/config.js";

const require=createRequire(import.meta.url);
const native=process.env.ATLAS_NATIVE_CANVAS==="1"?require("@napi-rs/canvas"):null;
const gradient={addColorStop(){}};
function fakeContext() {
  const nil=()=>{};
  return new Proxy({createRadialGradient:()=>gradient,createLinearGradient:()=>gradient,
    createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),createPattern:()=>({})},
    {get:(t,k)=>t[k]??nil});
}
globalThis.document={createElement:()=>native?native.createCanvas(1,1):{width:0,height:0,getContext:fakeContext}};
globalThis.Path2D=native?native.Path2D:class {};
const fetcher=globalThis.fetch;
let elevation,cover;
try {
  globalThis.fetch=async url=>new Response(await readFile(url));
  [elevation,cover]=await Promise.all([loadElevation(),loadHabitat()]);
} finally {globalThis.fetch=fetcher;}
assert.ok(elevation&&cover,"Geographic rasters must be available");
const terrain=new TerrainGen(undefined,elevation,cover);
const shore=makeShoreline(terrain), water=makeWaterways(terrain,shore);
const paint=makeVegetationPainter(terrain,water,shore,{distance:()=>Infinity});
const ground=native?makeGroundPainter(terrain,shore,water):null;
const grass=native?makeGrassPainter(terrain,shore,water):null;
const preview=process.env.ATLAS_WOODLAND_PREVIEW_DIR;
if(preview)await mkdir(preview,{recursive:true});
const find=(id,wanted,edge=false)=>{
  const place=places.find(p=>p.id===id),[u,v]=unprojectTerrain(place.x,place.y);
  let best=Infinity,point=null;
  for(let y=Math.round(v)-120;y<=Math.round(v)+120;y++)for(let x=Math.round(u)-120;x<=Math.round(u)+120;x++){
    const i=terrain.sampleIndex(x,y);
    if(i<0||!wanted.has(terrain.biome[i])||terrain.lake[i]||terrain.estuary[i])continue;
    if(edge && [i-1,i+1,i-TERRAIN_WIDTH,i+TERRAIN_WIDTH].every(k=>WOODLAND_BIOMES.has(terrain.biome[k])))continue;
    const d=(x-u)**2+(y-v)**2;
    if(d<best){best=d;point=projectTerrain(x+.5,y+.5);}
  }
  assert.ok(point,"Missing habitat near "+id);return point;
};
const scenes=[
  ["lowland-wood",find("winchester",new Set([Biome.OAK_WOODLAND,Biome.ROYAL_FOREST,Biome.BEECH_WOODLAND]))],
  ["woodland-edge",find("woodland-valley",WOODLAND_BIOMES,true)],
  ["pinewood",find("speyside",new Set([Biome.PINEWOOD]))],
  ["wet-woodland",find("loch-lomond",new Set([Biome.WET_WOODLAND]))],
  ["fen",find("fenland",new Set([Biome.FEN,Biome.SALT_MARSH]))],
  ["moor",find("dartmoor",new Set([Biome.HEATHER_MOOR,Biome.BLANKET_BOG]))]
];
const chosen=process.env.ATLAS_WOODLAND_SCENES?.split(",");
const results=[], fingerprint=createHash("sha256");
const median=values=>+values.sort((a,b)=>a-b)[Math.floor(values.length/2)].toFixed(2);
for(const [id,[x,y]] of scenes){
  if(chosen&&!chosen.includes(id))continue;
  const bounds=[x-256,y-128,x+256,y+128];
  const rows=[], canvas=native?native.createCanvas(1024,512):null;
  const ctx=canvas?canvas.getContext("2d"):fakeContext();
  if(canvas)ctx.setTransform(2,0,0,2,-bounds[0]*2,-bounds[1]*2);
  let reference;
  for(const [tier,season] of [[0,""],[2,""],[2,"spring"],[2,"autumn"],[2,"winter"]]){
    const times=[];let plants, visible, coldMs;
    for(let i=0;i<4;i++){
      if(canvas)ctx.clearRect(bounds[0],bounds[1],512,256);
      const start=performance.now();
      plants=paint(ctx,bounds,tier,[],season);
      const ms=performance.now()-start;
      if(i)times.push(ms);else coldMs=+ms.toFixed(2);
    }
    visible=plants.filter(p=>p.x>=bounds[0]&&p.x<bounds[2]&&p.y>=bounds[1]&&p.y<bounds[3]);
    const placement=JSON.stringify(visible.map(p=>[p.x,p.y,p.species,p.size,p.variant]));
    if(reference===undefined){reference=placement;fingerprint.update(placement);}
    else assert.equal(placement,reference,"LOD or seasonal placement changed: "+id);
    const species={};
    for(const p of visible)species[p.species]=(species[p.species]??0)+1;
    rows.push({tier,season,coldMs,ms:median(times),trees:visible.filter(p=>!p.shrub).length,shrubs:visible.filter(p=>p.shrub).length,species});
    if(canvas&&preview&&tier===2){
      ctx.clearRect(bounds[0],bounds[1],512,256);
      ground(ctx,bounds,1.76,season,true);
      if(season!=="winter")grass(ctx,bounds,season,()=>false);
      paint(ctx,bounds,tier,[],season);
      await writeFile(preview+"/"+id+"-"+(season||"base")+".png",canvas.toBuffer("image/png"));
    }
  }
  results.push({id,x,y,rows});
}
console.log(JSON.stringify({nativeCanvas:!!native,placementSignature:fingerprint.digest("hex"),cache:foliage.foliageCacheStats?.(),rssMiB:process.resourceUsage().maxRSS/1024,results},null,2));
