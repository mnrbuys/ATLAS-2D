import test from "node:test";
import assert from "node:assert/strict";
import { Biome } from "../src/config.js";
import { woodlandSample, woodlandStructure, standAge, forestFloorKind } from "../src/render/woodland.js";
import { castShadow, makeVegetationPainter, treeSpecies } from "../src/render/vegetation.js";
import { paintFoliage, movingLeaves, foliageStyle, foliagePalette, foliageCacheStats } from "../src/render/foliage-sprites.js";
import { makeDepthFoliage } from "../src/render/depth-foliage.js";
import { TextureBudget } from "../src/render/texture-budget.js";
import { unproject } from "../src/world/grid.js";

function fixture(biomeAt = () => Biome.OAK_WOODLAND) {
  const terrain = {biomeAt,index:()=>0,land:[1],estuary:[0],lake:[0],coast:[120],
    elevation:[75],hillshade:[.1],moisture:[.55]};
  const water = {distance:()=>1000};
  const shore = {sampleWorld(x,y,out){return Object.assign(out,{distance:50,width:.7});}};
  const roads = {distance:()=>1000};
  return {terrain,water,shore,roads};
}
const gradient = {addColorStop(){}};
function context() {
  return new Proxy({drawImage(){},createRadialGradient:()=>gradient,createLinearGradient:()=>gradient},
    {get(target,key){return target[key]??(()=>{});}});
}
function installCanvas() {
  globalThis.document = {createElement:()=>({width:0,height:0,getContext:context})};
}
const asKey = p => [p.x,p.y,p.size,p.species,p.variant,p.shrub];

test("woodland samples continuous, warped edge weights and selects only forest species habitats",()=>{
  const terrain={biomeAt:u=>u<0?Biome.OAK_WOODLAND:u===0?Biome.BEECH_WOODLAND:Biome.GRASSLAND};
  const out={};
  for(let x=-1;x<2;x+=.025) {
    woodlandSample(terrain,x,2,.1,-.08,.4,out);
    assert.ok(out.cover>=0&&out.cover<=1);
    const next=woodlandSample(terrain,x+.025,2,.1,-.08,.4,{});
    assert.ok(Math.abs(out.cover-next.cover)<.03);
    if(out.biome!==null)assert.ok([Biome.OAK_WOODLAND,Biome.BEECH_WOODLAND].includes(out.biome));
  }
  assert.equal(woodlandSample(terrain,4,2,0,0,0,{}).cover,0);
  assert.notEqual(woodlandSample(terrain,1,2,.25,.1,0,{}).cover,woodlandSample(terrain,1,2,-.25,-.1,0,{}).cover);
});

test("glades reduce canopy, ecotones support scrub, and exposed habitats remain open",()=>{
  const dense=woodlandStructure(1,.20,.10,0,.035,.9,{});
  const glade=woodlandStructure(1,-.44,.1,0,.035,.9,{});
  const edge=woodlandStructure(.5,0,0,0,0,.9,{});
  const fen=woodlandStructure(1,.5,.4,0,0,.025,{});
  assert.ok(dense.canopy>glade.canopy);
  assert.ok(edge.edge>dense.edge && glade.glade>.5);
  assert.ok(fen.canopy<=.025);
  assert.ok(standAge(.8,.25,.8,0)<standAge(.8,1,0,0));
});

test("placement does not change with zoom, season, or overlapping chunk bounds",()=>{
  const {terrain,water,shore,roads}=fixture((u,v)=>u<5?Biome.BEECH_WOODLAND:u<8?Biome.OAK_WOODLAND:Biome.GRASSLAND);
  const paint=makeVegetationPainter(terrain,water,shore,roads);
  const a=paint(context(),[0,120,400,360],0,[],"spring",null,()=>true);
  const b=paint(context(),[100,160,450,400],2,[],"winter",null,()=>true);
  const inner=plants=>plants.filter(p=>p.x>115&&p.x<385&&p.y>175&&p.y<345).map(asKey);
  assert.ok(inner(a).length>25);
  assert.deepEqual(inner(a),inner(b));
});

test("species selection includes ash and holly in lowland woods but preserves wet and pine habitats",()=>{
  const sample=biome=>new Set(Array.from({length:100},(_,i)=>treeSpecies(biome,75,100,1,i/100)));
  assert.ok(sample(Biome.OAK_WOODLAND).has("ash"));
  assert.ok(sample(Biome.BEECH_WOODLAND).has("holly"));
  assert.deepEqual(sample(Biome.WET_WOODLAND), new Set(["alder","willow","birch"]));
  assert.deepEqual(sample(Biome.PINEWOOD), new Set(["pine","birch","rowan"]));
});

test("woodland remains clear of water, buildings, fields and road surfaces",()=>{
  const {terrain,water,shore,roads}=fixture();
  water.distance=x=>Math.abs(x-40)-10;
  roads.distance=(x,y)=>Math.abs(y-180);
  const excluded=(x,y)=>x>125&&x<180&&y>110&&y<220;
  const pasture=(u,v,x,y)=>x>230&&x<270;
  const paint=makeVegetationPainter(terrain,water,shore,roads);
  const plants=paint(context(),[0,100,350,300],2,[],"spring",excluded,()=>true,pasture);
  assert.ok(plants.length>0);
  for(const p of plants) {
    assert.ok(water.distance(p.x,p.y)>5);
    assert.ok(roads.distance(p.x,p.y)>1);
    assert.ok(!excluded(p.x,p.y));
    assert.ok(!pasture(...unproject(p.x,p.y),p.x,p.y));
  }
});

test("spring floor species and autumn colours vary with habitat, evergreen styles remain stable",()=>{
  assert.equal(forestFloorKind(Biome.OAK_WOODLAND,.5,.2,"spring"),"bluebell");
  assert.equal(forestFloorKind(Biome.WET_WOODLAND,.8,.2,"spring"),"fern");
  assert.equal(forestFloorKind(Biome.PINEWOOD,.5,.2,"spring"),"bilberry");
  assert.equal(forestFloorKind(Biome.OAK_WOODLAND,.5,.99,"winter"),"deadwood");
  assert.notDeepEqual(foliagePalette("birch","autumn",6),foliagePalette("beech","autumn",6));
  assert.notDeepEqual(foliagePalette("beech","autumn",6),foliagePalette("beech","spring",6));
  assert.equal(foliageStyle("pine","autumn"),"");
  assert.equal(foliageStyle("holly","winter"),"winter");
  assert.equal(foliageStyle("oak","spring"),"spring");
});

test("sprite and animated leaf caches stay bounded across species, seasons and light grades",()=>{
  installCanvas();
  const species=["ash","holly","oak","beech","birch","pine","willow","alder","rowan","hawthorn","heather"];
  for (const sp of species) for (const season of ["spring","summer","autumn","winter","dormant",""])
    for(let variant=0;variant<=16;variant+=2) {
      const p={x:0,y:0,size:25,species:sp,variant,season};
      paintFoliage(context(),p,true);
      const patches=movingLeaves(p);
      assert.ok(patches.every(q=>Number.isFinite(q.x)&&Number.isFinite(q.y)));
    }
  const stats=foliageCacheStats();
  assert.ok(stats.bytes<=stats.limit && stats.entries<=450 && stats.leafPatches<=128);
});

test("depth-sorted tree textures share references and release inactive seasonal overlays",()=>{
  installCanvas();
  const memory=new TextureBudget({limit:0});
  const pixi={
    Container:class {position={set(){}};addChild(){}destroy(){}},
    Sprite:class {constructor(texture){this.texture=texture;}},
    Texture:{EMPTY:{},from:canvas=>({source:{pixelWidth:canvas.width,pixelHeight:canvas.height},destroy(){this.destroyed=true;}})}
  };
  const draw=makeDepthFoliage(pixi,new pixi.Container(),memory);
  const plants=[{x:0,y:20,size:25,species:"ash",variant:6,depthSorted:true},{x:25,y:20,size:25,species:"ash",variant:6,depthSorted:true}];
  const layers=[{active:new Map([[1,{plants}]])}];
  const seasons=new Map([["autumn",{layers}]]);
  draw(layers,0,1,[-100,-100,100,100],seasons,[{style:"autumn",alpha:.8}],[]);
  assert.equal(memory.entries.size,2);
  for(const e of memory.entries.values())assert.equal(e.users,2);
  draw(layers,0,1,[-100,-100,100,100],seasons,[],[]);
  memory.trim();
  assert.equal(memory.entries.size,1);
  draw(layers,-1,0,[-100,-100,100,100],seasons,[],[]);
  memory.trim();
  assert.equal(memory.bytes,0);
});


test("bare winter broadleaves cast branch shadows instead of full summer ovals",()=>{
  const calls=[];
  const ctx=context();
  ctx.ellipse=()=>calls.push("ellipse");
  ctx.stroke=()=>calls.push("stroke");
  const plant={x:0,y:0,size:30,species:"oak",shrub:false};
  castShadow(ctx,{...plant,season:"winter"},true);
  assert.ok(calls.includes("stroke")&&!calls.includes("ellipse"));
  calls.length=0;
  castShadow(ctx,{...plant,season:"spring"},true);
  assert.ok(calls.includes("ellipse"));
  calls.length=0;
  castShadow(ctx,{...plant,species:"pine",season:"winter"},true);
  assert.ok(calls.includes("ellipse"));
});
