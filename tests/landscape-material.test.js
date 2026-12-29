import test from "node:test";
import assert from "node:assert/strict";
import { hash } from "../src/math.js";
import { Biome } from "../src/config.js";
import { groundKind } from "../src/render/ground-variation.js";
import { blendedGroundKind, localLandShade, materialDetail, fieldTone, fieldRowStyle, groundCoverBiome } from "../src/render/landscape-material.js";

test("uniform terrain reuses the original kind; mixed terrain blends continuously", () => {
  const grass = Biome.GRASSLAND, oak = Biome.OAK_WOODLAND;
  const samples = new Uint8Array([grass,oak,grass,grass,oak,grass]);
  const out = {};
  assert.equal(blendedGroundKind(new Uint8Array(4).fill(grass),2,.2,.9,out),groundKind(grass));
  assert.equal(blendedGroundKind(samples,3,.5,.5,out).soil,.5);
  assert.equal(out.litter,.5);
  const left = {...blendedGroundKind(samples,3,1-1e-6,.4,out)};
  const right = {...blendedGroundKind(samples,3,1+1e-6,.4,out)};
  assert.ok(Math.abs(left.soil-right.soil)<1e-5);
  assert.ok(Math.abs(left.litter-right.litter)<1e-5);
  assert.equal(blendedGroundKind(new Uint8Array(4).fill(Biome.SEA),2,.2,.9,out),null);
});

test("local relief is directional, bounded and does not change elevation or water", () => {
  const terrain={land:new Uint8Array(9).fill(1),lake:new Uint8Array(9),estuary:new Uint8Array(9),
    elevation:new Float32Array([100,100,100,80,100,120,100,100,100]),
    coast:new Uint8Array(9).fill(80),hillshade:new Float32Array(9),
    sampleIndex:(u,v)=>u>=0&&u<3&&v>=0&&v<3?v*3+u:-1};
  const original=terrain.elevation.slice();
  const uphill=localLandShade(terrain,4,1,1);
  assert.ok(uphill>0&&uphill<.15);
  assert.deepEqual(terrain.elevation,original);
  terrain.coast[4]=0;
  assert.equal(localLandShade(terrain,4,1,1),0);
  terrain.coast[4]=80; terrain.lake[4]=1;
  assert.equal(localLandShade(terrain,4,1,1),0);
});

test("fine texture is stable, bounded, and subdued by snow", () => {
  const kind=groundKind(Biome.GRASSLAND);
  for(let x=-100;x<100;x++){
    const grain=hash(x,9,52)-.5;
    const value=materialDetail(kind,false,.3,grain);
    assert.equal(value,materialDetail(kind,false,.3,grain));
    assert.ok(Math.abs(value)<10);
    assert.equal(materialDetail(kind,true,.3,grain),value*.28);
  }
  assert.equal(materialDetail(null,false,0,0),0);
});

test("field and row variation is stable across stages and bounded", () => {
  const field={id:12,u0:22.25,v0:17};
  assert.equal(fieldTone(field),fieldTone({...field,stage:"Ripe"}));
  assert.notEqual(fieldTone(field),fieldTone({...field,id:13}));
  for(let row=0;row<100;row++){
    const style=fieldRowStyle(field.id,row);
    assert.deepEqual(style,fieldRowStyle(field.id,row));
    assert.ok(style.width>=.8&&style.width<=1.2);
    assert.ok(style.alpha>=.68&&style.alpha<=1);
  }
});

test("ground painter produces identical texels in overlapping chunk regions", async () => {
  const {makeGroundPainter} = await import("../src/render/ground.js");
  class Canvas {
    getContext() { return this.context ??= {
      createImageData:(w,h)=>({width:w,height:h,data:new Uint8ClampedArray(w*h*4)}),
      putImageData:image=>{this.image=image;},
      createPattern:()=>({}),fillRect(){},drawImage(){}
    }; }
  }
  const originalDocument=globalThis.document;
  const originalPath=globalThis.Path2D;
  globalThis.document={createElement:()=>new Canvas()};
  globalThis.Path2D=class {};
  try {
    const side=64, cells=side*side;
    const terrain={
      land:new Uint8Array(cells).fill(1),lake:new Uint8Array(cells),estuary:new Uint8Array(cells),
      elevation:Float32Array.from({length:cells},(_,i)=>70+i%side),
      hillshade:new Float32Array(cells).fill(.12),coast:new Uint8Array(cells).fill(120),
      sampleIndex:(u,v)=>Math.max(0,Math.min(side-1,v))*side+Math.max(0,Math.min(side-1,u)),
      index(u,v){return this.sampleIndex(Math.floor(u/2),Math.floor(v/2));},
      biomeAt(u){return u%4<2?Biome.GRASSLAND:Biome.OAK_WOODLAND;}
    };
    const shoreline={paint(){},coastDistance:new Float32Array(cells).fill(10),
      sampleWorld(x,y,out){out.distance=10;},freshwaterWorld:()=>10};
    const painter=makeGroundPainter(terrain,shoreline,{rasterChannels:()=>null});
    function paint(bounds,season) {
      let image;
      painter({drawImage(canvas){image=canvas.image;},createPattern:()=>({}),fillRect(){}},bounds,2,season,true);
      return image;
    }
    for(const season of ["spring","winter"]){
      const a=paint([0,1000,64,1064],season),b=paint([32,1000,96,1064],season);
      for(let y=0;y<a.height;y++){
        const l=(y*a.width+16)*4,r=y*b.width*4;
        assert.deepEqual(a.data.slice(l,l+16*4),b.data.slice(r,r+16*4),season+" row "+y);
      }
    }
  } finally {
    globalThis.document=originalDocument;
    globalThis.Path2D=originalPath;
  }
});

test("grass cover is mixed in the biome fringe without changing world biomes", () => {
  const terrain={biomeAt:(u,v)=>u>=1?Biome.OAK_WOODLAND:Biome.GRASSLAND};
  assert.equal(groundCoverBiome(terrain,.5,.5,.1,.1),Biome.GRASSLAND);
  assert.equal(groundCoverBiome(terrain,1.5,.5,.9,.9),Biome.OAK_WOODLAND);
  assert.equal(groundCoverBiome(terrain,1,.5,.1,.1),Biome.OAK_WOODLAND);
  assert.equal(groundCoverBiome(terrain,1,.5,.9,.1),Biome.GRASSLAND);
});
