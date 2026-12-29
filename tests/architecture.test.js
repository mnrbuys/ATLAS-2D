import test from "node:test";
import assert from "node:assert/strict";
import { architectureFor, architectureStyle, buildingCondition, constructionVisualStage, nextConditionTick, withArchitecture } from "../src/render/architecture.js";
import { geoToTile } from "../src/world/britain.js";
import { shingleStyle } from "../src/render/shingles.js";
import { makeHovelSurface, hovelAppearance } from "../src/render/hovel-art.js";
import { makeConstructionSurface } from "../src/render/construction-art.js";
import { paintPlacedBuilding } from "../src/render/building-scale.js";
import { BuildingManager, constructionPhase } from "../src/systems/BuildingManager.js";
import { FieldManager } from "../src/systems/FieldManager.js";
import { Calendar } from "../src/systems/Calendar.js";
import { serializeGame, applyGame, SAVE_VERSION } from "../src/systems/SaveGame.js";
import { Villagers } from "../src/systems/Villagers.js";
import { DIAGONAL_FRAME, withGroundFrame } from "../src/world/grid.js";

function site(lon,lat,extra={}) {
  const [u,v]=geoToTile(lon,lat);
  return {type:"hovel-3x3-stone",u0:u,v0:v,u1:u+.5,v1:v+.5,...extra};
}
const terrain={index:()=>0,elevation:[90],moisture:[.5],coast:[120],biome:[6],land:[true],lake:[],estuary:[],channel:[],biomeAt:()=>6};

test("regional materials are stable across rotation, LOD, and season, with distinct geographic palettes",()=>{
  const points=[[-1.31,51.06],[.26,52.4],[-3.9,52.6],[-4.2,57.1]];
  const styles=points.map(([lon,lat])=>architectureFor(site(lon,lat),terrain,0));
  assert.deepEqual(styles.map(s=>s.region),["lowland","east","west","upland"]);
  assert.equal(new Set(styles.map(s=>s.plaster)).size,4);
  for(const [i,[lon,lat]] of points.entries()) {
    const s=site(lon,lat,{rotation:3});
    assert.equal(architectureFor(s,terrain,1000).key,styles[i].key);
  }
  assert.equal(architectureFor(site(-4,57,{type:"timber-quay"}),terrain,1000).key,"default");
});

test("new buildings age in three visual bands, while legacy and incomplete sites remain compatible",()=>{
  const s={builtAt:100,type:"farmhouse"};
  assert.deepEqual([100,459,460,1899,1900].map(t=>buildingCondition(s,t)),[0,0,1,1,2]);
  assert.equal(nextConditionTick(s,101),460);
  assert.equal(nextConditionTick(s,460),1900);
  assert.equal(nextConditionTick(s,1900),Infinity);
  assert.equal(buildingCondition({},50),1);
  assert.equal(buildingCondition(s,3000,true),0);
  assert.equal(buildingCondition({...s,construction:{}},3000),0);
});

test("material scope is synchronous and restored after errors",()=>{
  const previous=architectureStyle(), style=architectureFor(site(-4,57,{builtAt:0}),terrain,2000);
  const base=shingleStyle("oak",36);
  assert.throws(()=>withArchitecture(style,()=>{
    assert.equal(architectureStyle(),style);
    assert.notDeepEqual(shingleStyle("oak",36),base);
    throw Error("test");
  }),/test/);
  assert.equal(architectureStyle(),previous);
  assert.deepEqual(shingleStyle("oak",36),base);
});

test("six visual milestones preserve three simulation phases and emit independent changes",()=>{
  const samples=[0,17,34,50,67,84,99];
  assert.deepEqual(samples.map(completion=>constructionVisualStage({completion,construction:{}})),[1,2,3,4,5,6,6]);
  assert.deepEqual(samples.map(completion=>constructionPhase({completion,construction:{}})),[1,1,2,2,3,3,3]);
  const fields=new FieldManager(terrain), manager=new BuildingManager(terrain,fields,35);
  fields.fields=[];manager.buildings=[];
  const b=manager.place("hovel-3x3",4,4);
  let visual=0,phases=[];
  manager.addEventListener("constructionvisualchange",()=>visual++);
  manager.addEventListener("appearancechange",()=>phases.push(constructionPhase(b)));
  for(let i=0;i<6;i++)manager.applyWork(b,b.construction.required/6+1e-7);
  assert.equal(b.completion,100);
  assert.equal(b.builtAt,35);
  assert.deepEqual(phases,[2,3,0]);
  assert.equal(visual,3);
});

function fakeContext(commands) {
  const gradient={addColorStop(){}};
  return new Proxy({createRadialGradient:()=>gradient,createLinearGradient:()=>gradient,
    fill(){commands.push(["fill",this.fillStyle]);},stroke(){commands.push(["stroke",this.strokeStyle,this.lineWidth]);}},
    {get(target,key){return target[key]??((...args)=>{if(["moveTo","lineTo","ellipse"].includes(key))commands.push([key,...args]);});}});
}
function local(siteType="hovel-3x3-stone"){return {type:siteType,u0:0,v0:0,u1:.5,v1:.5,rotation:0,appearanceSeed:hovelAppearance(914)};}
function paint(painter,b,frozen,lod,stage,diagonal=false){
  const calls=[];globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>fakeContext(calls)})};
  return {surface:withGroundFrame(diagonal?DIAGONAL_FRAME:null,()=>paintPlacedBuilding(painter,b,frozen,lod,stage)),calls};
}
test("regional artwork and age differ without modifying canvas bounds or animation anchor",()=>{
  const a=architectureFor(site(-1.31,51.06,{builtAt:0}),terrain,10);
  const b=architectureFor(site(-4.2,57.1,{builtAt:0}),terrain,1810);
  const left=paint(makeHovelSurface,{...local(),architectureStyle:a},false,0);
  const right=paint(makeHovelSurface,{...local(),architectureStyle:b},false,0);
  const bounds=s=>[s.left,s.top,s.width,s.height,s.canvas.width,s.canvas.height];
  assert.deepEqual(bounds(left.surface),bounds(right.surface));
  assert.deepEqual(left.surface.effects,right.surface.effects);
  assert.notDeepEqual(left.calls,right.calls);
  assert.deepEqual(left.calls,paint(makeHovelSurface,{...local(),architectureStyle:a},false,0).calls);
});

test("every construction milestone is distinct and works with diagonal rotation, snow and coarse detail",()=>{
  const b={...local(),rotation:2},styles=[];
  for(let stage=1;stage<=6;stage++){
    const {surface,calls}=paint(makeConstructionSurface,b,false,0,stage);
    styles.push(JSON.stringify(calls));
    assert.ok(surface.width>0&&surface.height>0&&calls.length>5);
    const alternate=paint(makeConstructionSurface,b,true,2,stage,true);
    assert.ok(alternate.calls.length>5);
    for(const c of alternate.calls)if(c[0]==="moveTo"||c[0]==="lineTo"||c[0]==="ellipse")
      assert.ok(c.slice(1).every(Number.isFinite));
  }
  assert.equal(new Set(styles).size,6);
});

test("completion date round-trips as optional version-one save metadata",()=>{
  const fields=new FieldManager(terrain), buildings=new BuildingManager(terrain,fields,400);
  fields.fields=[];buildings.buildings=[];
  const b=buildings.create("hovel-3x3",4,4);b.builtAt=35;
  const old=buildings.create("hovel-3x3",5,4);
  const calendar=new Calendar();calendar.restore(400);
  const baseline={buildings:[],fields:[],sections:[],roads:new Set()};
  const population=new Villagers(buildings,[]);
  const roads={placedRoads:[],sections:new Set(),demolish(){}};
  const data=JSON.parse(JSON.stringify(serializeGame({calendar,buildings,fields,roadManager:roads,population,baseline,camera:{x:0,y:0,zoom:1},founding:{stage:"done"}})));
  assert.equal(data.version,SAVE_VERSION);
  assert.equal(data.buildings[0].builtAt,35);
  assert.ok(!Object.hasOwn(data.buildings[1],"builtAt"));
  const f2=new FieldManager(terrain),b2=new BuildingManager(terrain,f2);
  f2.fields=[];b2.buildings=[];const p2=new Villagers(b2,[]);
  assert.deepEqual(applyGame(data,{calendar:new Calendar(),buildings:b2,fields:f2,roadManager:roads,population:p2,baseline}),[]);
  assert.equal(b2.buildings[0].builtAt,35);
  assert.equal(b2.buildings[1].builtAt,undefined);
  assert.equal(buildingCondition(b2.buildings[0],400),1);
  assert.equal(buildingCondition(b2.buildings[1],400),1);
});
