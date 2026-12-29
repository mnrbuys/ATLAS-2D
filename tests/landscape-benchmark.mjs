// CPU-only terrain material benchmark. Canvas submission and water rendering
// are intentionally stubbed: use browser-benchmark.cjs for end-to-end FPS.
import { Biome } from "../src/config.js";
import { performance } from "node:perf_hooks";
const {makeGroundPainter} = await import(process.argv[2] ?? "../src/render/ground.js");
class FakeContext {
  createImageData(w,h) { return {data:new Uint8ClampedArray(w*h*4)}; }
  putImageData() {}
  createPattern() { return {}; }
  fillRect() {}
  drawImage() {}
}
globalThis.document = {createElement:()=>({getContext:()=>new FakeContext()})};
globalThis.Path2D = class {};
const side=128, cells=side*side;
const terrain={
  land:new Uint8Array(cells).fill(1),estuary:new Uint8Array(cells),lake:new Uint8Array(cells),
  elevation:Float32Array.from({length:cells},(_,i)=>80+(i%side)*2),
  hillshade:Float32Array.from({length:cells},(_,i)=>Math.sin(i%side*.1)*.2),
  coast:new Uint8Array(cells).fill(120),
  sampleIndex:(u,v)=>Math.max(0,Math.min(side-1,v))*side+Math.max(0,Math.min(side-1,u)),
  index(u,v){return this.sampleIndex(Math.floor(u/2),Math.floor(v/2));},
  biomeAt(u,v){return Math.floor(u/3+Math.sin(v*.6))%2===0?Biome.GRASSLAND:Biome.OAK_WOODLAND;}
};
const shoreline={paint(){},coastDistance:new Float32Array(cells).fill(10)};
const painter=makeGroundPainter(terrain,shoreline,{rasterChannels:()=>null});
const surface=new FakeContext();
for(const [detail,step,span] of [["coarse",7,1024],["medium",4,1024],["close",1.76,512]]){
  const bounds=[0,1600,span,1600+span/2];
  const close=detail==="close";
  for(let i=0;i<4;i++) painter(surface,bounds,step,"spring",close);
  const times=[];
  for(let i=0;i<12;i++){
    const start=performance.now();
    painter(surface,bounds,step,"spring",close);
    times.push(performance.now()-start);
  }
  times.sort((a,b)=>a-b);
  console.log(JSON.stringify({detail,medianMs:+times[6].toFixed(2),p90Ms:+times[10].toFixed(2)}));
}
