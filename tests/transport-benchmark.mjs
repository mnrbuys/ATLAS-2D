// Optional native Canvas benchmark. Copy to the same path on the parent
// revision for an identical road workload. No production dependency.
import {createRequire} from "node:module";
import {performance} from "node:perf_hooks";
import {writeFileSync} from "node:fs";
import {makeCellRoadPainter} from "../src/render/road-cell-painter.js";
import {Road} from "../src/world/roads.js";
const {createCanvas,Path2D,DOMMatrix}=createRequire(import.meta.url)("@napi-rs/canvas");
Object.assign(globalThis,{document:{createElement:()=>createCanvas(1,1)},Path2D,DOMMatrix});
const water={distance:(x,y)=>Math.abs(x-160)-21};
const roads=[];
for(let i=0;i<9;i++){
  const y=16+i*28, surface=[Road.MUD,Road.GRAVEL,Road.STONE][i%3];
  roads.push({surface,points:[[5,y],[72,y-5],[116,y+4],[204,y-3],[269,y+6],[315,y]]});
}
for(let i=0;i<4;i++){
  const x=[39,92,224,284][i];
  roads.push({surface:i%2?Road.GRAVEL:Road.STONE,points:[[x,5],[x+4,96],[x-4,172],[x,260]]});
}
const bounds=[0,0,320,270],renderer=makeCellRoadPainter(roads,water,()=>true,()=>true);
function draw(tier,season){
  const resolution=[.6,1.25,3][tier],canvas=createCanvas(Math.ceil(320*resolution),Math.ceil(270*resolution)),ctx=canvas.getContext("2d");
  ctx.scale(resolution,resolution);ctx.fillStyle=season==="winter"?"#aab4a4":"#747c53";ctx.fillRect(0,0,320,270);
  renderer.paint(ctx,bounds,false,tier,season);
  ctx.fillStyle="#608d94";ctx.fillRect(139,0,42,270);
  renderer.paint(ctx,bounds,true,tier,season);
  ctx.getImageData(canvas.width>>1,canvas.height>>1,1,1);return canvas;
}
const median=a=>a.sort((a,b)=>a-b)[a.length>>1];
for(const tier of [0,1,2]){
  draw(tier,"summer");draw(tier,"winter");
  const samples=[];
  for(let i=0;i<5;i++){
    const t=performance.now();for(let j=0;j<3;j++)draw(tier,j%2?"winter":"summer");
    samples.push((performance.now()-t)/3);
  }
  console.log(JSON.stringify({tier,medianMs:+median(samples).toFixed(2),roads:roads.length,bridges:renderer.existing.reduce((a,r)=>a+r.prepared.bridges.length,0)}));
}
if(process.argv[2])writeFileSync(process.argv[2],draw(2,"summer").toBuffer("image/png"));
try{
  const {paintCart}=await import("../src/render/cart-art.js");
  const t=performance.now(),gallery=createCanvas(640,320),ctx=gallery.getContext("2d");ctx.fillStyle="#747c53";ctx.fillRect(0,0,640,320);
  let bytes=0,count=0;
  for(const [row,cargo] of ["timber","stone","sacks","crates"].entries())for(let heading=0;heading<8;heading++)for(let frame=0;frame<4;frame++)for(const lod of [2,3]){
    const {canvas}=paintCart(cargo,heading,frame,lod);
    canvas.getContext("2d").getImageData(0,0,1,1);
    bytes+=canvas.width*canvas.height*4;count++;
    if(frame===0&&lod===3)ctx.drawImage(canvas,heading*80,row*80,80,70);
  }
  console.log(JSON.stringify({cartVariants:count,cartTotalMs:+(performance.now()-t).toFixed(2),cartMiB:+(bytes/1048576).toFixed(3)}));
  if(process.argv[2])writeFileSync(process.argv[2]+".carts.png",gallery.toBuffer("image/png"));
}catch(e){if(e.code!=="ERR_MODULE_NOT_FOUND")throw e;}
