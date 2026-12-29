// Optional native Canvas paint/smoke benchmark. Works on the parent revision
// too. Requires @napi-rs/canvas on the benchmark machine, not in production.
import { createRequire } from "node:module";
import { performance } from "node:perf_hooks";
import { writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import * as people from "../src/render/peasant-art.js";
import { herdSprites } from "../src/render/livestock-art.js";
import { makeFieldSurface } from "../src/render/field-detail.js";
import { unproject } from "../src/world/grid.js";
import { edgeDistance, fieldPoly } from "../src/systems/field-shape.js";
import { makeHedgePieces, pastureGates } from "../src/render/pasture-art.js";
const {createCanvas,Path2D,ImageData}=createRequire(import.meta.url)("@napi-rs/canvas");
globalThis.document={createElement:()=>createCanvas(1,1)};
globalThis.Path2D=Path2D;globalThis.ImageData=ImageData;
const feature=!!people.villagerClothing;
const actions=[null,"Plowing","Sowing","Harvesting","Hammering","Carrying","Carcass","Digging","Watering","Picking","Weeding","GardenSowing","Slaughtering"];
const styles=["villager","farmer","artisan","food","fisher","herder","trader","clerk","child"];
const soil=["#887044","#cca96d","#51412e"];
const plot={id:65,u0:10,v0:10,u1:12,v1:11.5,poly:[[10,10],[12,10],[12,10.75],[11.25,11.5],[10,11.5]],stage:"Ripe",crop:"wheat"};
const pasture=(id,type)=>({id,pastureType:type,u0:0,v0:0,u1:3,v1:3,herd:Array.from({length:40},(_,i)=>({born:i%5===0?900:-900})),grass:300,hay:0});
function read(canvas) {
  canvas.getContext("2d").getImageData(canvas.width>>1,canvas.height>>1,1,1);
  return canvas.width*canvas.height*4;
}
function assertInk(canvas){
  const d=canvas.getContext("2d").getImageData(0,0,canvas.width,canvas.height).data;
  assert.ok(d.some((v,i)=>i%4===3&&v>100));
}
function villagers(lod) {
  let bytes=0,count=0;
  // Only compare real renderer variants at the coarse LODs (no tools or
  // animation there). Fine and mid-detail sample the same set of actions.
  if(lod<2){
    for(let i=0;i<12;i++){
      bytes+=read(people.paintWalker(i<6,i%6,feature?-1:0,lod,null,"villager"));count++;
    }
    return {bytes,count};
  }
  for(const [i,action] of actions.entries())for(let frame=0;frame<8;frame++){
    bytes+=read(people.paintWalker(i%2===0,i%6,frame,lod,action,styles[i%styles.length]));count++;
  }
  return {bytes,count};
}
function herd(lod) {
  const shared=new Map();let bytes=0,count=0;
  const acquire=(key,paint)=>{
    if(!shared.has(key)){
      const surface=paint();shared.set(key,{key,surface});bytes+=read(surface.canvas);count++;
    }
    return shared.get(key);
  };
  // Two herds per species to measure sharing across plots as well as within them.
  for(let i=0;i<4;i++){
    const animals=herdSprites(pasture(i+1,i%2?"cow-pasture":"sheep-pasture"),1000,lod,false,acquire);
    if(!feature)for(const {surface,walk} of animals)for(const s of [surface,...walk]){
      bytes+=read(s.canvas);count++;
    }
  }
  return {bytes,count};
}
function fields(lod) {
  let bytes=0,count=0;
  for(const stage of ["Plowed","Sown","Growing","Ripe","Stubble"]){
    const surface=makeFieldSurface({...plot,stage},false,soil,null,null,"summer",lod,1,false);
    bytes+=read(surface.canvas);count++;
  }
  return {bytes,count};
}
const bench=(name,fn,lods)=>{
  const results=[];
  for(const lod of lods){
    const run=()=>{const start=performance.now(),result=fn(lod);return {...result,ms:performance.now()-start};};
    run();const median=[run(),run(),run()].sort((a,b)=>a.ms-b.ms)[1];
    results.push({name,lod,paints:median.count,ms:+median.ms.toFixed(1),rgbaMiB:+(median.bytes/2**20).toFixed(3)});
  }
  return results;
};
console.log(JSON.stringify({revision:feature?"step11":"parent",results:[...bench("villagers",villagers,[0,1,2,3]),...bench("herds",herd,[0,1,2]),...bench("crop",fields,[0,1,2])]},null,2));
let checked=0;
for(const [i,style] of styles.entries())for(const action of actions)for(const frame of [0,2,4,6]){
  assertInk(people.paintPeasant(i%2===0,i%6,frame,3,action,style));checked++;
}
// Ensure the larger walking frames remain compatible with texture dimensions
// and every frame is drawable, including reduced motion's idle pose.
for(const lod of [0,1,2,3])for(const action of actions){
  assertInk(people.paintWalker(false,3,0,lod,action,"farmer"));checked++;
}
for(const lod of [0,1,2])for(const type of ["cow-pasture","sheep-pasture"]){
  for(const {assets,surface,walk} of herdSprites(pasture(7,type),1000,lod,true)){
    for(const art of assets?.map(a=>a.surface)??[surface,...walk]){assertInk(art.canvas);checked++;}
  }
}
console.log("Native raster smoke checks:",checked);
// Sample moving crop-stamp ground anchors (the same source as static stems).
// This also tests the nearest permitted inset along the diagonal edge.
const cropPreview=makeFieldSurface(plot,false,soil,null,null,"summer",0,1,true);
const distances=cropPreview.crops.map(({x,y})=>edgeDistance(fieldPoly(plot),...unproject(x,y)));
console.log("Moving crop samples:",distances.length,"nearest edge:",+Math.min(...distances).toFixed(3),
  "within 0.12 map tiles:",distances.filter(d=>d<.12).length);
if(process.argv[2]){
  const W=1080,H=830,canvas=createCanvas(W,H),c=canvas.getContext("2d");
  c.fillStyle="#8b9a73";c.fillRect(0,0,W,H);
  c.font="14px sans-serif";c.textAlign="center";c.fillStyle="#242b20";
  function put(canvas,x,y,w,h,label){
    const a=Math.min((w-8)/canvas.width,(h-24)/canvas.height);
    c.drawImage(canvas,x+(w-canvas.width*a)/2,y+(h-24-canvas.height*a)/2,canvas.width*a,canvas.height*a);
    c.fillStyle="#20271a";c.fillText(label,x+w/2,y+h-6);
  }
  for(const [i,style] of styles.entries())put(people.paintPeasant(i%2===0,i%6,-1,3,null,style),i*120,0,120,165,style);
  for(const [i,action] of actions.slice(1,7).entries())put(people.paintPeasant(i%2===0,i%6,3,3,action,styles[i]),i*180,166,180,165,action);
  for(let i=0;i<8;i++)put(people.paintPeasant(false,3,i,3,null,"farmer"),i*135,332,135,125,"Walk "+(i+1));
  const kinds=["cow-pasture","sheep-pasture"];
  for(const [i,type] of kinds.entries()){
    const herd=herdSprites(pasture(7,type),1000,0,false),animal=herd[1];
    const frames=animal.assets?.map(a=>a.surface)??[animal.surface,...animal.walk];
    frames.forEach((surface,j)=>put(surface.canvas,j*150,460+i*88,150,88,["Graze","Walk 1","Walk 2","Walk 3","Walk 4","Alert","Rest"][j]));
  }
  for(let i=0;i<3;i++){
    const s=makeFieldSurface({...plot,stage:["Plowed","Ripe","Stubble"][i]},false,soil,null,null,"summer",0,1,false);
    const field={...plot,stage:["Plowed","Ripe","Stubble"][i]};
    const combined=createCanvas(s.canvas.width,s.canvas.height),ctx=combined.getContext("2d");
    ctx.drawImage(s.canvas,0,0);
    const sx=s.canvas.width/s.width,sy=s.canvas.height/s.height;
    for(const {surface:h} of makeHedgePieces(field,false,0,pastureGates(field)))
      ctx.drawImage(h.canvas,(h.left-s.left)*sx,(h.top-s.top)*sy,h.width*sx,h.height*sy);
    put(combined,i*360,634,360,196,["Ploughed","Ripe","Stubble"][i]);
  }
  writeFileSync(process.argv[2],canvas.toBuffer("image/png"));
}
