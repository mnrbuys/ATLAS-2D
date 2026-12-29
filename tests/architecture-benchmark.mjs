// Optional native-Canvas smoke/CPU paint benchmark; no browser or GPU required.
// Run: node tests/architecture-benchmark.mjs [preview.png]
// Requires @napi-rs/canvas available to Node on the benchmark machine.
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import assert from "node:assert/strict";
import { BUILDINGS } from "../src/systems/BuildingManager.js";
import { PLACEMENT_CELL_SIZE, DIAGONAL_FRAME, withGroundFrame } from "../src/world/grid.js";
import { geoToTile } from "../src/world/britain.js";
import { paintPlacedBuilding } from "../src/render/building-scale.js";
import { makeBuildingSurface } from "../src/render/building-art.js";
import { makeHovelSurface, hovelAppearance } from "../src/render/hovel-art.js";
import { makeConstructionSurface } from "../src/render/construction-art.js";
import { makeChurchSurface } from "../src/render/parish-church-art.js";
import { makeFarmhouseSurface } from "../src/render/farmhouse-art.js";
import { makeBarnSurface } from "../src/render/barn-art.js";
import { makeWatermillSurface } from "../src/render/watermill-art.js";
import { makeTavernSurface } from "../src/render/tavern-art.js";
import { makeBlacksmithSurface } from "../src/render/smithy-art.js";
import { makeSchoolSurface } from "../src/render/school-art.js";
import { makeStorehouseSurface } from "../src/render/storehouse-art.js";
import { makeMarketHallSurface } from "../src/render/market-hall-art.js";
import { makeFirewoodYardSurface } from "../src/render/firewood-yard-art.js";
const architecture = await import("../src/render/architecture.js").catch(error=>{
  if(error.code==="ERR_MODULE_NOT_FOUND" && error.message.includes("/render/architecture.js"))return null;
  throw error;
});
const { createCanvas, Path2D, ImageData }=createRequire(import.meta.url)("@napi-rs/canvas");
globalThis.document={createElement:()=>createCanvas(1,1)};
globalThis.Path2D=Path2D;globalThis.ImageData=ImageData;
const painters={
  "hovel-3x3":makeHovelSurface,"hovel-3x3-stone":makeHovelSurface,
  farmhouse:makeFarmhouseSurface,barn:makeBarnSurface,"stone-church":makeChurchSurface,
  tavern:makeTavernSurface,"water-mill":makeWatermillSurface,school:makeSchoolSurface,
  blacksmith:makeBlacksmithSurface,storehouse:makeStorehouseSurface,"trade-house":makeMarketHallSurface,
  "carpenters-workshop":makeBuildingSurface,"joiners-workshop":makeBuildingSurface,"firewood-yard":makeFirewoodYardSurface,
};
const places=[[-1.31,51.06],[.26,52.4],[-3.9,52.6],[-4.2,57.1]];
const terrain={index:()=>0,elevation:[90],moisture:[.5],coast:[120],biome:[6]};
function paint(type,{region=0,age=100,rotation=0,lod=0,frozen=false,stage=0,diagonal=false}={}){
  const def=BUILDINGS[type],u1=def.width*PLACEMENT_CELL_SIZE,v1=def.height*PLACEMENT_CELL_SIZE;
  const [u,v]=geoToTile(...places[region]);
  const profile=architecture?.architectureFor({type,u0:u,v0:v,u1:u+u1,v1:v+v1,builtAt:0,...(stage?{construction:{}}:{})},terrain,age);
  const local={type,u0:0,v0:0,u1,v1,rotation,waterEdge:1,appearanceSeed:hovelAppearance(914),architectureStyle:profile};
  const surface=withGroundFrame(diagonal?DIAGONAL_FRAME:null,()=>paintPlacedBuilding(stage?makeConstructionSurface:painters[type],local,frozen,lod,stage||914));
  assert.ok(surface.canvas.width>0&&surface.canvas.height>0);
  // Read one pixel to flush native rendering; interior content is checked in the smoke run.
  surface.context.getImageData(surface.canvas.width>>1,surface.canvas.height>>1,1,1);
  return surface;
}
const types=Object.keys(painters);
function sample(lod){
  const t=performance.now();let bytes=0;
  for(const [i,type] of types.entries()){
    const opts={region:i%4,age:2000,rotation:i%4,lod,frozen:i%3===0};
    for(const stage of [0,...(architecture?[2,4,6]:[1,2,3])]){
      const {canvas}=paint(type,{...opts,stage});bytes+=canvas.width*canvas.height*4;
    }
  }
  return {ms:performance.now()-t,bytes};
}
const results=[];
for(let lod=0;lod<3;lod++){
  const cold=sample(lod);const warm=[sample(lod),sample(lod),sample(lod)].sort((a,b)=>a.ms-b.ms)[1];
  results.push({lod,paints:types.length*4,coldMs:+cold.ms.toFixed(1),warmMs:+warm.ms.toFixed(1),rgbaMiB:+(warm.bytes/2**20).toFixed(2)});
}
console.log(JSON.stringify({revision:architecture?"step10":"parent",results},null,2));
// Smoke check full artwork and each milestone at all LODs (season and rotation
// alternate); ensure real, non-empty pixels rather than merely valid bounds.
let count=0;
for(const [i,type] of types.entries())for(let lod=0;lod<3;lod++)for(let stage=0;stage<=(architecture?6:3);stage++){
  const {canvas,context}=paint(type,{region:i%4,age:2000,rotation:(i+stage)%4,lod,stage,diagonal:stage%2!==0,frozen:(i+stage)%2===0});
  const data=context.getImageData(0,0,canvas.width,canvas.height).data;
  assert.ok(data.some((value,j)=>j%4===3&&value>100),type+" stage "+stage);count++;
}
console.log("Native paint smoke passed:",count);
if(process.argv[2]){
  const cols=6,w=180,h=150,canvas=createCanvas(cols*w,4*h),ctx=canvas.getContext("2d");
  ctx.fillStyle="#82936b";ctx.fillRect(0,0,canvas.width,canvas.height);
  function put(index,label,type,opts){
    const s=paint(type,opts),x=(index%cols)*w,y=Math.floor(index/cols)*h;
    const scale=Math.min((w-12)/s.canvas.width,(h-26)/s.canvas.height);
    ctx.drawImage(s.canvas,x+(w-s.canvas.width*scale)/2,y+8+(h-26-s.canvas.height*scale)/2,s.canvas.width*scale,s.canvas.height*scale);
    ctx.fillStyle="#202919";ctx.font="13px sans-serif";ctx.textAlign="center";ctx.fillText(label,x+w/2,y+h-8);
  }
  for(let i=0;i<4;i++)put(i,["Lowland","East","West","Upland"][i],"hovel-3x3-stone",{region:i,age:2000});
  put(4,"Fresh timber","hovel-3x3",{region:1,age:100});put(5,"Weathered timber","hovel-3x3",{region:1,age:2000});
  for(let i=0;i<6;i++)put(i+6,"Construction "+(i+1),"farmhouse",{stage:architecture?i+1:Math.ceil((i+1)/2)});
  for(let i=0;i<6;i++)put(i+12,types[i+2],types[i+2],{region:i%4,age:2000});
  for(let i=0;i<6;i++)put(i+18,types[i+8],types[i+8],{region:i%4,age:2000,frozen:true,diagonal:true});
  writeFileSync(process.argv[2],canvas.toBuffer("image/png"));
}
