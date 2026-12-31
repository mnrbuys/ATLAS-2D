import test from "node:test";
import assert from "node:assert/strict";
import { ChunkLayer, chunkBudget } from "../src/render/chunk-layer.js";
import { chunkMask, stripPainter } from "../src/render/chunk-surface.js";
import { collectWaterMotion } from "../src/render/water-motion.js";
import { makeAmbientMotion } from "../src/render/ambient-motion.js";

function layers() {
  const log = [], pool = {sprites:[]};
  class Container {
    addChild() {}
    removeChild() {}
  }
  const pixi = {Container, Sprite:class {position={set(){}}}, Texture:{from:canvas=>canvas}};
  const make = name => new ChunkLayer(pixi,new Container(),function* (key) {
    try {
      log.push(name + key);
      yield;
      yield;
      return {canvas:{key},width:64,height:32,left:0,top:0};
    } finally { log.push("end " + name + key); }
  },4,null,pool);
  return {base:make("base"), season:make("season"), log};
}
const wanted = key => new Map([[key,[key]]]);
function strip() {
  let now = 0;
  return chunkBudget(()=>now+=6);
}
test("one shared unfinished paint, visible only after the last strip",()=>{
  const {base,season,log}=layers();
  for (let i=0;i<2;i++) {
    const budget=strip();
    assert.equal(base.sync(wanted("A"),1,null,budget),0);
    assert.equal(season.sync(wanted("A"),1,null,budget),0);
    assert.equal(budget.installed,false);
    assert.deepEqual(log,["baseA"]);
  }
  const budget=strip();
  assert.equal(base.sync(wanted("A"),1,null,budget),1);
  assert.equal(budget.installed,true);
  assert.equal(season.sync(wanted("A"),1,null,strip()),0);
  assert.equal(season.sync(wanted("A"),1,null,chunkBudget(()=>0)),1);
  assert.deepEqual(log,["baseA","end baseA","seasonA","end seasonA"]);
});
test("changing tiers, panning away and editing a footprint discard unfinished paint",()=>{
  const {base,season,log}=layers();
  base.sync(wanted("A"),1,null,strip());
  base.sync(wanted("B"),1,null,strip());
  base.invalidate(["B"]);
  base.sync(wanted("B"),1,null,strip());
  base.sync(null);
  assert.equal(season.sync(wanted("C"),1,null,chunkBudget(()=>0)),1);
  assert.deepEqual(log,["baseA","end baseA","baseB","end baseB","baseB","end baseB","seasonC","end seasonC"]);
  assert.equal(base.active.size,0);
});
test("synchronous rendering drains strips and padded diamond masks retain the edges",()=>{
  const paint=stripPainter(function* (n){yield;yield;return n;});
  assert.equal(paint(9),9);
  const inside=chunkMask(-260,-4,260,260,27);
  assert.ok(inside(256,128) && inside(0,256) && inside(-128,64));
  assert.ok(inside(-128,54));
  assert.ok(!inside(-250,2));
});
test("open water uses fewer stable samples and retains narrow stream samples",()=>{
  const water={
    waterDistance:()=>-60,
    reachesIn:()=>[{index:3,points:[{}, {x:14,y:20,width:3}]}],
    sampleSurface(x,y,out){
      Object.assign(out,{edge:-60,channel:x===14 && y===20,tide:0,tidal:0,radius:6,dx:1,dy:0});
    }
  };
  const collect=()=>collectWaterMotion([0,0,480,270],water,()=>false);
  const points=collect();
  assert.ok(points.length>850 && points.length<1200);
  assert.ok(points.some(p=>p.x===14 && p.y===20));
  assert.deepEqual(collect(),points);
});
test("camera movement defers ambient work and repeated refreshes respect the frame cap",t=>{
  const ctx={resetTransform(){},clearRect(){},setTransform(){}};
  const canvas={getContext:()=>ctx,setAttribute(){}};
  globalThis.document={createElement:()=>canvas};
  t.after(()=>{delete globalThis.document;});
  let paints=0;
  const chunks={
    rapids:{prepareFoam:()=>[()=>paints++],addMotion:()=>[]},
    structures:{occludeMotion(){}},fieldManager:{fields:[]},buildingManager:{buildings:[]}
  };
  const camera={bounds:()=>[0,0,200,100],projection:[1,0,0,1],screenAt:()=>[0,0],zoom:2.8};
  const motion=makeAmbientMotion({appendChild(){}},chunks);
  const draw=(now,moving=false)=>motion.draw(camera,now,false,{},false,moving);
  motion.refresh(2);
  draw(0,true);
  assert.ok(canvas.hidden);
  draw(16);
  assert.equal(paints,1);
  motion.refresh(2);
  draw(49);
  assert.equal(paints,1);
  draw(83);
  assert.equal(paints,2);
  motion.refresh(0);
  draw(100);
  assert.ok(canvas.hidden);
});
