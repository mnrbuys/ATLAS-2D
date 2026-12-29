// Real-map CPU smoke/benchmark with Canvas draw submission stubbed.
// Run on the parent and feature with identical assets and node versions.
// This measures actual terrain generation, water indexing, map material
// painting and current collection; it does not measure Pixi/GPU frame rates.
import {readFile,writeFile,mkdir} from "node:fs/promises";
import {createHash} from "node:crypto";
import {performance} from "node:perf_hooks";
import assert from "node:assert/strict";
import {TerrainGen} from "../src/TerrainGen.js";
import {loadElevation} from "../src/world/elevation.js";
import {loadHabitat} from "../src/world/habitat.js";
import {makeShoreline} from "../src/world/shoreline.js";
import {makeWaterways} from "../src/render/waterways.js";
import {makeGroundPainter} from "../src/render/ground.js";
import {surveyRivers} from "../src/world/river-navigation.js";
import {collectWaterMotion} from "../src/render/water-motion.js";
import {places} from "../src/world/geography.js";

const savedFetch=globalThis.fetch;
let elevation,cover;
try{
  globalThis.fetch=async url=>new Response(await readFile(url));
  [elevation,cover]=await Promise.all([loadElevation(),loadHabitat()]);
} finally {globalThis.fetch=savedFetch;}
if(!elevation||!cover)throw Error("Missing geographic raster data");
const start=performance.now(),terrain=new TerrainGen(undefined,elevation,cover);
const terrainMs=performance.now()-start;
const shoreStart=performance.now(),shore=makeShoreline(terrain);
const shoreMs=performance.now()-shoreStart;
const channelStart=performance.now(),water=makeWaterways(terrain,shore);
const channelMs=performance.now()-channelStart;
const surveyStart=performance.now(),survey=surveyRivers(terrain,water);
const surveyMs=performance.now()-surveyStart;

class Context {
  createImageData(width,height){return {width,height,data:new Uint8ClampedArray(width*height*4)};}
  putImageData(image){this.image=image;}
  createPattern(){return {};}
  fillRect(){}
  drawImage(canvas){if(canvas.width>260&&canvas.context?.image)this.raster=canvas.context.image;}
  save(){}
  restore(){}
  transform(){}
  stroke(){}
}
globalThis.document={createElement:()=>({getContext(){return this.context??=new Context();}})};
globalThis.Path2D=class{moveTo(){}lineTo(){}quadraticCurveTo(){}};
const context=new Context(),paint=makeGroundPainter(terrain,shore,water);
const scenes=["dorset-coast","southampton-water","woodland-valley","loch-lomond","thames-mouth"]
  .map(id=>places.find(p=>p.id===id));
const rapid=survey.rapids.find(r=>r.drop>=15);
if(rapid){const p=rapid.points[Math.floor(rapid.points.length/2)];scenes.push({id:"steep-rapid",x:p.x,y:p.y});}
const results=[],signature=createHash("sha256");
const preview=process.env.ATLAS_WATER_PREVIEW_DIR;
if(preview)await mkdir(preview,{recursive:true});
for(const {id,x,y} of scenes){
  const bounds=[x-256,y-128,x+256,y+128],samples=[],motionSamples=[];
  let particles=[];
  for(let i=0;i<5;i++){
    let now=performance.now();
    paint(context,bounds,1.76,"spring",true);
    if(i)samples.push(performance.now()-now);
    now=performance.now();
    particles=collectWaterMotion(bounds,water,()=>false);
    if(i)motionSamples.push(performance.now()-now);
  }
  // Geometry fingerprints are independent of the painted colours and
  // visual current; the same locations must agree with the previous revision.
  const geometry=new Float64Array(32*16);
  for(let i=0;i<geometry.length;i++){
    geometry[i]=water.waterDistance(bounds[0]+(i%32)*16,bounds[1]+Math.floor(i/32)*16);
  }
  signature.update(Buffer.from(geometry.buffer));
  if(preview && context.raster){
    const {data,width,height}=context.raster;
    const rgb=Buffer.alloc(width*height*3);
    for(let i=0;i<width*height;i++){
      rgb[i*3]=data[i*4];rgb[i*3+1]=data[i*4+1];rgb[i*3+2]=data[i*4+2];
    }
    await writeFile(preview+"/"+id+".ppm",Buffer.concat([Buffer.from("P6\n"+width+" "+height+"\n255\n"),rgb]));
  }
  assert.ok(particles.every(p=>[p.x,p.y,p.speed,p.dx,p.dy,p.length,p.alpha,p.tide].every(Number.isFinite)));
  const median=times=>+times.sort((a,b)=>a-b)[Math.floor(times.length/2)].toFixed(2);
  results.push({id,paintMs:median(samples),collectMs:median(motionSamples),particles:particles.length});
}
console.log(JSON.stringify({terrainMs,shoreMs,channelMs,surveyMs,rapids:survey.rapids.length,
  steepDrops:survey.rapids.filter(r=>r.drop>=15).length,geometrySignature:signature.digest("hex"),rssMiB:process.resourceUsage().maxRSS/1024,results},null,2));
