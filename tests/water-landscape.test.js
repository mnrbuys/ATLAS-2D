import test from "node:test";
import assert from "node:assert/strict";
import { makeWaterways } from "../src/render/waterways.js";
import { collectWaterMotion,waterPhase } from "../src/render/water-motion.js";
import { bankProfile,bendAt,bendShoal,beachWidth,riverBankWidth,mouthCurrentWeight } from "../src/render/water-landscape.js";
import { cascadeSegments,paintCascade,CASCADE_DROP } from "../src/render/cascade.js";
import { unproject } from "../src/world/grid.js";
import { SHORE_UNITS } from "../src/world/water-material.js";

function fixture({curves,downstream,flow,coast=()=>500,lake=()=>Infinity,tide=0}){
  const n=downstream.length, channel=curves.map(c=>c?2:0);
  const terrain={channel,downstream,flow,land:new Array(n).fill(1),
    lake:new Array(n).fill(0),pond:new Array(n).fill(0),estuary:new Array(n).fill(0),
    biome:new Array(n).fill(6),elevation:new Array(n).fill(25),
    moisture:new Array(n).fill(.5),riverGuides:new Set(downstream.map((_,i)=>i)),
    channelCurve:i=>curves[i].map(p=>unproject(...p))};
  return makeWaterways(terrain,{influence:new Array(n).fill(tide),
    sampleWorld:(x,y,out)=>Object.assign(out,{distance:coast(x,y)/SHORE_UNITS,tide,rock:0,marsh:0}),
    freshwaterWorld:(x,y)=>lake(x,y)/SHORE_UNITS});
}
const line=(ax,ay,bx,by)=>[[ax,ay],[(2*ax+bx)/3,(2*ay+by)/3],[(ax+2*bx)/3,(ay+2*by)/3],[bx,by]];
const confluence=()=>fixture({curves:[line(-70,0,0,0),line(0,-70,0,0),line(0,0,70,0),null],
  downstream:[2,2,3,3],flow:[600,360,960,960]});

test("connected tributaries blend directions while the signed water union is unchanged",()=>{
  const water=confluence(), current=water.sampleSurface(-2,-3,{},true), ordinary=water.sampleSurface(-2,-3,{});
  assert.ok(current.flowDx>0 && current.flowDy>0);
  assert.ok(Math.abs(Math.hypot(current.flowDx,current.flowDy)-1)<1e-10);
  for(const key of ["edge","river","lake","sea","channel","fresh","radius","dx","dy"])
    assert.equal(current[key],ordinary[key],key);
  assert.equal(current.edge,water.waterDistance(-2,-3));
  assert.equal(ordinary.flowStrength,0);
  const after=water.sampleSurface(55,0,{},true);
  assert.ok(after.flowDx>.99 && Math.abs(after.flowDy)<.01);
});

test("nearby but hydrologically unrelated reaches do not steer one another",()=>{
  const water=fixture({curves:[line(-70,0,0,0),line(0,-70,0,0),null,null],
    downstream:[2,3,2,3],flow:[600,360,600,360]});
  const p=water.sampleSurface(-2,-3,{},true);
  assert.equal(p.flowDx,p.dx);assert.equal(p.flowDy,p.dy);
});

test("river-to-lake and river-to-estuary currents extend and disperse without opening new water",()=>{
  for(const basin of ["coast","lake"]){
    const water=fixture({curves:[line(-60,0,60,0),null],downstream:[1,1],flow:[360,360],
      [basin]:x=>-x,tide:basin==="coast"?.9:0});
    const inland=water.sampleSurface(-30,0,{},true);
    const mouth=water.sampleSurface(12,0,{},true);
    const jet=water.sampleSurface(30,0,{},true);
    const far=water.sampleSurface(200,0,{},true);
    assert.equal(inland.flowStrength,1);
    assert.ok(mouth.flowStrength>0 && mouth.flowDx>.99);
    assert.equal(jet.channel,false);
    assert.ok(jet.flowStrength>0 && jet.flowStrength<mouth.flowStrength);
    assert.equal(far.flowStrength,0);
    assert.equal(mouth.edge,water.waterDistance(12,0));
    assert.equal(far.channel,false);
    assert.equal(water.distance(200,0)<0,basin==="lake");
    assert.equal(mouth.flowTide,basin==="coast"?.9:0);
  }
  assert.ok(mouthCurrentWeight(-6,-4,12)>mouthCurrentWeight(-30,4,12));
});

test("outside scour and inside deposits widen the bank and lighten shallow water",()=>{
  const left=bendAt({x:0,y:0},{x:1,y:0},{x:2,y:1});
  assert.ok(left>0);
  const inner=bankProfile(left,8,10),outer=bankProfile(left,-8,10);
  assert.ok(inner>128 && outer<128);
  assert.ok(riverBankWidth(inner)>riverBankWidth(128) && riverBankWidth(128)>riverBankWidth(outer));
  assert.ok(bendShoal(.4,inner)>.4 && bendShoal(.4,outer)<.4);
  assert.ok(beachWidth(0,0,0,0)>beachWidth(1,0,0,0));
  assert.ok(beachWidth(0,1,1,0)>beachWidth(0,1,0,0));
});

test("curved river bank texture and signed edges match on overlapping raster chunks",()=>{
  const water=fixture({curves:[[[-60,0],[-15,0],[25,20],[25,70]],null],downstream:[1,1],flow:[360,360]});
  function sample(left){
    const g=water.rasterChannels(left,-20,50,60,2);
    return {edge:g.edge.slice(0,3000),profile:g.profile.slice(0,3000),bank:g.bankColor.slice(0,9000)};
  }
  const a=sample(-60),b=sample(-20);
  let inside=0,outside=0;
  for(let y=0;y<60;y++)for(let x=0;x<30;x++){
    const i=y*50+x+20,j=y*50+x;
    assert.equal(a.edge[i],b.edge[j]);
    if(!Number.isFinite(a.edge[i]))continue;
    assert.equal(a.profile[i],b.profile[j]);
    if(a.edge[i]>=0)assert.deepEqual(a.bank.slice(i*3,i*3+3),b.bank.slice(j*3,j*3+3));
    if(a.profile[i]>140)inside++;
    if(a.profile[i]<116)outside++;
  }
  assert.ok(inside>0 && outside>0);
});

test("water motion respects existing bridges and tidal phase reversal",()=>{
  const water=confluence(),bridge=(x,y)=>Math.abs(x)<3 && y>4;
  const points=collectWaterMotion([-42,-42,42,22],water,bridge);
  assert.ok(points.some(p=>p.width>0 && p.dx>0 && p.dy>0));
  for(const p of points)assert.ok(water.waterDistance(p.x,p.y)<0 && !bridge(p.x,p.y));
  const tide={phase:.5,tide:1,speed:.1},turn=Math.PI/.18;
  assert.ok(waterPhase(turn+.1,tide)<waterPhase(turn,tide));
});

test("only large surveyed drops get deterministic, bridge-safe cascade sheets",()=>{
  const site={index:20,drop:24,points:[{x:0,y:0,width:12},{x:100,y:0,width:12}]};
  const water={waterDistance:(x,y)=>Math.abs(y)-12};
  assert.deepEqual(cascadeSegments({...site,drop:CASCADE_DROP-1},water),[]);
  const sheets=cascadeSegments(site,water);
  assert.ok(sheets.length>1);
  assert.deepEqual(sheets,cascadeSegments(site,water));
  assert.deepEqual(cascadeSegments(site,water,()=>true),[]);
  assert.deepEqual(cascadeSegments(site,{waterDistance:()=>1}),[]);
  assert.ok(sheets.every(s=>water.waterDistance(s.x,s.y)<-s.width));
  function frame(time){
    const calls=[],ctx={save(){},restore(){},beginPath(){},moveTo(){},lineTo(...p){calls.push(p);},stroke(){}};
    paintCascade(ctx,sheets,time,"flow");
    return calls;
  }
  assert.deepEqual(frame(0),frame(0));assert.notDeepEqual(frame(0),frame(.3));
});
