import test from "node:test";
import assert from "node:assert/strict";
import { villagerClothing, walkerAction, walkerFrame, walkingAction, paintPeasant, paintWalker } from "../src/render/peasant-art.js";
import { herdSprites, herdKey, HERD_POSES, hoofStride } from "../src/render/livestock-art.js";
import { TextureBudget } from "../src/render/texture-budget.js";
import { createFieldRenderer } from "../src/systems/FieldRenderer.js";
import { makeFieldSurface } from "../src/render/field-detail.js";
import { cropInset, soilFringe, FIELD_EDGE } from "../src/render/field-margin.js";
import { fieldCells, fieldContains } from "../src/systems/field-shape.js";
import { pastureGates } from "../src/render/pasture-art.js";
import { stockPasture } from "../src/systems/Livestock.js";

// Canvas command recording tests remain dependency-free in CI. The optional
// character-benchmark.mjs exercises real native rasterisation separately.
function installCanvas(){
  const canvases=[];
  globalThis.document={createElement(){
    const calls=[],gradient={addColorStop(){}};
    const ctx=new Proxy({createLinearGradient:()=>gradient,createRadialGradient:()=>gradient,createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)})},{
      get(t,k){return t[k]??((...args)=>{calls.push([k,...args]);});},
      set(t,k,v){calls.push([k,v]);t[k]=v;return true;}
    });
    const canvas={width:0,height:0,getContext:()=>ctx,calls};canvases.push(canvas);return canvas;
  }};
  return canvases;
}
const plot=(id=5,kind="cow-pasture")=>{
  const f={id,pastureType:kind,u0:1,v0:1,u1:3,v1:2};stockPasture(f,0);
  f.herd=Array.from({length:18},(_,i)=>({born:i%3===0?0:-1000}));return f;
};

test("occupation clothing and haulage actions are bounded and match the actual job",()=>{
  assert.deepEqual(["farmhouse","blacksmith","bakery","fishery","barn","market-stall","timber-church"].map(type=>villagerClothing({work:{type},age:25})),
    ["farmer","artisan","food","fisher","herder","trader","clerk"]);
  assert.equal(villagerClothing({age:9,work:{type:"farmhouse"}}),"child");
  assert.equal(villagerClothing({age:25,buildTask:{},work:{type:"farmhouse"}}),"artisan");
  assert.equal(walkerAction({action:"Fetching Barley"}),null);
  assert.equal(walkerAction({action:"Carrying Barley"}),"Carrying");
  assert.equal(walkerAction({action:"Carrying",slaughter:true,carrying:true}),"Carcass");
  assert.equal(walkerAction({action:"Plowing"}),"Plowing");
  assert.equal(walkerAction(null,"Watering"),"Watering");
  assert.equal(walkerAction({action:"unknown task"}),null);
  assert.ok(walkingAction("Carcass")&&!walkingAction("Harvesting"));
  assert.equal(walkerFrame(19,0,false,false,"Plowing"),-1);
  assert.equal(walkerFrame(19,3,true,false,null),-1);
  assert.equal(walkerFrame(19,3,true,false,"Plowing"),2);
  assert.equal(walkerFrame(19,3,false,false,null),3);
});

test("eight walking poses, work cycles and clothing generate distinct, deterministic art",()=>{
  installCanvas();
  const paint=(frame,action=null,style="farmer")=>paintPeasant(false,1,frame,3,action,style);
  const frames=Array.from({length:8},(_,i)=>JSON.stringify(paint(i).calls));
  assert.equal(new Set(frames).size,8);
  assert.deepEqual(paint(3).calls,paint(3).calls);
  assert.notDeepEqual(paint(-1).calls,paint(-1,null,"artisan").calls);
  for(const action of ["Plowing","Sowing","Harvesting","Hammering","Carrying","Carcass","Digging","Watering","Weeding","Picking","GardenSowing","Slaughtering"]){
    const a=paint(1,action),b=paint(4,action);
    assert.deepEqual([a.width,a.height],[192,96]);
    assert.notDeepEqual(a.calls,b.calls);
  }
  for(const lod of [0,1,2,3]){
    const a=paintWalker(false,0,2,lod,null,"farmer");
    assert.equal(a.height,[3,8,16,32][lod]);
    assert.ok(Math.abs(a.width/a.height-2/3)<.07);
  }
});

test("livestock share deterministic frame keys and retain identical anchors across poses",()=>{
  installCanvas();
  const f=plot(),cache=new Map(),get=(key,paint)=>{
    if(!cache.has(key))cache.set(key,{key,surface:paint()});
    return cache.get(key);
  };
  let herd=herdSprites(f,1000,0,false,get),size=cache.size;
  const repeated=herdSprites(f,1000,0,false,get);
  assert.equal(herd.length,f.herd.length);
  assert.equal(cache.size,size);
  assert.deepEqual(herd.map(a=>a.at),repeated.map(a=>a.at));
  for(const [i,a] of herd.entries()){
    assert.equal(a.assets.length,HERD_POSES.length);
    assert.equal(a.assets[0],repeated[i].assets[0]);
    assert.ok(fieldContains(f,...a.at));
    assert.equal(new Set(a.assets.map(x=>JSON.stringify(x.surface.canvas.calls))).size,7);
    const anchors=a.assets.map(({surface:s})=>[s.left,s.top,s.width,s.height]);
    anchors.forEach(anchor=>assert.deepEqual(anchor,anchors[0]));
    for(let n=1;n<200;n++){
      const pose=a.move(1000+n/10);
      assert.ok(pose.frame>=0&&pose.frame<7);
      assert.ok(fieldContains(f,...a.at));
    }
    assert.equal(a.move(1020,true).frame,0);
  }
  assert.equal(herdSprites(f,1000,2,true,get).length,16);
  assert.ok(herdSprites(f,1000,2,true,get).every(a=>a.assets.length===1));
  const young=plot(6,"sheep-pasture");assert.notEqual(herdKey(young,1,0),herdKey(young,1000,0));
  assert.equal(new Set(HERD_POSES.slice(1,5).map(p=>JSON.stringify(hoofStride(p,0,.5,.2)))).size,4);
});

test("field renderer releases shared herd textures on zoom changes, removal and camera culling",()=>{
  installCanvas();
  class Container{
    children=[];
    position={set:(x,y)=>{this.x=x;this.y=y;}};
    scale={x:1,y:1};anchor={set(){}};
    addChild(child){child.parent?.removeChild(child);this.children.push(child);child.parent=this;return child;}
    removeChild(child){this.children=this.children.filter(c=>c!==child);child.parent=null;}
    getChildIndex(child){return this.children.indexOf(child);}
    destroy(){this.parent?.removeChild(this);}
  }
  class Sprite extends Container{constructor(texture){super();this.texture=texture;}}
  class Graphics extends Container{poly(){return this;}fill(){return this;}}
  const pixi={Container,Sprite,Graphics,Texture:{from:canvas=>({source:{pixelWidth:canvas.width,pixelHeight:canvas.height},destroy(){assert.ok(!this.destroyed);this.destroyed=true;}})}};
  const world=new Container(),manager=new EventTarget(),field=plot();
  manager.fields=[field];manager.tick=10;
  const memory=new TextureBudget({limit:0});
  const renderer=createFieldRenderer(pixi,world,manager,{},null,memory);
  const camera={zoom:4,bounds:()=>[-1000,-1000,1000,1000],reducedMotion:false};
  renderer.update(camera,[],0,1);
  assert.ok(memory.entries.size>0);
  const fine=[...memory.entries.keys()];
  assert.ok([...memory.entries.values()].some(e=>e.users>1));
  camera.zoom=.3;renderer.update(camera,[],2,1);
  assert.ok(fine.every(t=>t.destroyed));
  assert.ok(memory.entries.size>0);
  camera.bounds=()=>[2000,2000,3000,3000];renderer.update(camera,[],2,1);
  assert.equal(memory.bytes,0);
  camera.bounds=()=>[-1000,-1000,1000,1000];renderer.update(camera,[],2,1);
  assert.ok(memory.bytes>0);
  manager.fields=[];manager.dispatchEvent(new CustomEvent("footprintchange",{detail:field}));
  memory.trim();
  assert.equal(memory.bytes,0);
});

test("narrowed feather and crop margin remain within small shaped plots without moving hedge gates",()=>{
  assert.ok(FIELD_EDGE.feather<=.075 && FIELD_EDGE.planted<=.065);
  assert.equal(cropInset(2),.065);assert.equal(soilFringe(2,2),.075);
  assert.ok(cropInset(.125)<.125/2);assert.ok(soilFringe(.125,1)<.125/2);
  installCanvas();
  globalThis.Path2D=class{moveTo(){}lineTo(){}closePath(){}};
  const field=Object.freeze({id:1,u0:0,v0:0,u1:1,v1:1,stage:"Ripe",crop:"wheat",poly:Object.freeze([[0,0],[1,0],[1,.5],[.5,1],[0,1]].map(Object.freeze))});
  const cells=fieldCells(field).map(p=>p.slice()),gates=pastureGates(field);
  assert.ok(cells.length>0);
  for(const lod of [0,1,2]){
    const surface=makeFieldSurface(field,false,["#887044","#cca96d","#51412e"],null,null,"summer",lod,1,false);
    assert.ok(surface.canvas.width>0&&surface.canvas.height>0);
  }
  assert.deepEqual(fieldCells(field),cells);
  assert.deepEqual(pastureGates(field),gates);
});
