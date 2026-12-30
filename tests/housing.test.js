import test from "node:test";
import assert from "node:assert/strict";
import { gardenStatus } from "../src/systems/Gardens.js";
import { gardenLayout } from "../src/render/garden-art.js";
import { gardenFenceGate } from "../src/render/garden-gate-location.js";
import { fieldPoly } from "../src/systems/field-shape.js";
import { Biome } from "../src/config.js";
import { BUILDINGS, BuildingManager, buildingFootprint, entranceEdge } from "../src/systems/BuildingManager.js";
import { FieldManager } from "../src/systems/FieldManager.js";
import { Villagers } from "../src/systems/Villagers.js";
import { Calendar } from "../src/systems/Calendar.js";
import { makeFootpaths } from "../src/systems/Footpaths.js";
import { waitingReason } from "../src/systems/Construction.js";
import { houseMaterials, materialPlan } from "../src/systems/Housing.js";
import { heatHouseholds } from "../src/systems/heating.js";
import { serializeGame, applyGame } from "../src/systems/SaveGame.js";

function world(){
  const terrain={index:()=>0,land:[1],estuary:[0],channel:[0],biomeAt:()=>Biome.GRASSLAND};
  const fields=new FieldManager(terrain);
  const buildings=new BuildingManager(terrain,fields);
  fields.fields=[];
  buildings.buildings.length=0;
  fields.setBuildingOverlap(r=>buildings.overlaps(r));
  const roadManager=Object.assign(new EventTarget(),{sections:[],placedRoads:[]});
  fields.path=makeFootpaths(buildings,roadManager,{}, {distance:()=>10},()=>true);
  const population=new Villagers(buildings,[]);
  return {fields,buildings,population,roadManager,calendar:new Calendar(),camera:{},
    baseline:{buildings:[],fields:[],sections:[],roads:new Set()}};
}

function town(){
  const game=world(), {buildings,population}=game;
  const workshop=buildings.create("builders-workshop",3,4);
  const home=buildings.create("hovel-2x2",4,4);
  const store=buildings.create("storehouse",5,4);
  const village=population.forSite(home);
  village.grace=90;
  village.portions=200;
  village.heatReserve=2000;
  const stock=store.inventory.output;
  Object.assign(stock,{Planks:20,"Wooden Shingles":20});
  assert.ok(village.workers(workshop).length);
  return {...game,home,store,stock,village,workshop};
}

function run(game,days) {
  const end=game.buildings.tick+days;
  while(game.buildings.tick<end)game.population.advance(Math.min(end,game.buildings.tick+.25));
  game.calendar.restore(end);
}

function reload(game){
  const data=JSON.parse(JSON.stringify(serializeGame(game)));
  const copy=world();
  assert.deepEqual(applyGame(data,copy),[]);
  return copy;
}

test("each timber and stone house upgrades twice on its original footprint in all eight orientations",()=>{
  const hovels=Object.values(BUILDINGS).filter(b=>b.housingTier===1);
  assert.equal(hovels.length,6);
  assert.equal(new Set(hovels.map(b=>b.upgradeTo)).size,6);
  for(const base of hovels){
    const next=BUILDINGS[base.upgradeTo];
    assert.equal(next.housingTier,2);
    assert.equal(next.beds,base.beds+2);
    assert.equal(next.workerCapacity,0);
    assert.equal(next.id.endsWith("-stone"),base.id.endsWith("-stone"));
    assert.equal(houseMaterials(next.id).Planks-houseMaterials(next.id,true).Planks,3);
    const final=BUILDINGS[next.upgradeTo];
    assert.equal(final.housingTier,3);
    assert.equal(final.beds,base.beds+4);
    assert.equal(final.workerCapacity,0);
    assert.equal(final.id.endsWith("-stone"),base.id.endsWith("-stone"));
    assert.equal(final.upgradeTo,null);
    for(const diagonal of [true,false])for(let rotation=0;rotation<4;rotation++){
      const rect=type=>buildingFootprint(type,7,8,rotation,diagonal);
      const entrance=type=>entranceEdge({...rect(type),type,rotation});
      assert.deepEqual(rect(next.id),rect(base.id));
      assert.equal(entrance(base.id),entrance(next.id));
      assert.deepEqual(rect(final.id),rect(base.id));
      assert.equal(entrance(base.id),entrance(final.id));
    }
  }
});

test("upgrade retains residents, garden and inventory and opens two extra beds at handover",()=>{
  const game=town(),{buildings,fields,village,home,stock}=game;
  const garden=fields.create({u0:4,v0:4.375,u1:4.375,v1:4.75},"garden",undefined,home);
  assert.ok(garden);
  const residents=village.occupants(home);
  assert.ok(residents.length);
  home.inventory.output.Vegetables=7;
  const id=home.id;
  assert.equal(buildings.upgradeHouse(home),true);
  assert.equal(buildings.upgradeHouse(home),false);
  run(game,4);
  assert.ok(home.completion>0 && home.completion<100);
  assert.equal(BUILDINGS[home.type].beds,2);
  assert.equal(home.garden,garden);
  assert.equal(residents[0].home,home);
  run(game,10);
  assert.equal(home.type,"cottage-3x3");
  assert.equal(home.id,id);
  assert.equal(BUILDINGS[home.type].beds,4);
  assert.equal(home.inventory.output.Vegetables,7);
  assert.equal(garden.house,home);
  assert.equal(residents[0].home,home);
  assert.equal(village.sites.filter(b=>b===home).length,1);
  assert.equal(BUILDINGS[home.type].upgradeTo,"townhouse-3x3");
  assert.deepEqual(stock,{Planks:17,"Wooden Shingles":16});

  stock["Cut Stone"]=2;
  assert.ok(buildings.upgradeHouse(home));
  run(game,2);
  assert.match(waitingReason(game.population,home),/2 Wooden Furniture/);
  assert.ok(buildings.cancelUpgrade(home));
  assert.deepEqual(stock,{Planks:17,"Wooden Shingles":16,"Cut Stone":2});
  stock["Wooden Furniture"]=2;
  assert.ok(buildings.upgradeHouse(home));
  run(game,4);
  assert.ok(home.completion>0 && home.completion<100);
  assert.equal(BUILDINGS[home.type].beds,4);
  assert.equal(residents[0].home,home);
  run(game,12);
  assert.equal(home.type,"townhouse-3x3");
  assert.equal(home.id,id);
  assert.equal(BUILDINGS[home.type].beds,6);
  assert.equal(residents[0].home,home);
  assert.equal(home.inventory.output.Vegetables,7);
  assert.equal(garden.house,home);
  assert.equal(home.garden,garden);
  assert.equal(buildings.upgradeHouse(home),false);
  assert.deepEqual(stock,{Planks:11,"Wooden Shingles":10,"Cut Stone":0,"Wooden Furniture":0});
});

test("direct construction waits for a whole kit, and a queued house does not delay simpler buildings",()=>{
  const game=town(),{buildings,population,village,stock}=game;
  stock.Planks=2;
  const home=buildings.place("cottage-4x4-stone",4,5,1,undefined,true);
  assert.ok(home);
  assert.equal(population.forSite(home),undefined);
  const shed=buildings.place("small-storehouse",5,5);
  run(game,13);
  assert.equal(home.completion,0);
  assert.match(waitingReason(population,home),/6 Planks/);
  assert.equal(shed.completion,100);
  assert.equal(stock["Wooden Shingles"],20);
  stock.Planks=8;
  run(game,30);
  assert.equal(home.completion,100);
  assert.equal(population.forSite(home),village);
  assert.ok(village.homes.includes(home));
  assert.deepEqual(stock,{Planks:0,"Wooden Shingles":12});
});

test("materials in transit are protected, and unstarted work can be cancelled without loss",()=>{
  const game=town(),{buildings,fields,village,home,store,stock}=game;
  const worker=village.residents[0];
  worker.farmTask={haul:true,source:store,item:"Planks",load:19};
  assert.equal(materialPlan(village,houseMaterials("cottage-3x3",true)).missing,"2 Planks");
  worker.farmTask=null;
  fields.path=()=>[];
  assert.ok(buildings.upgradeHouse(home));
  run(game,1);
  assert.equal(home.upgrade.blocked,true);
  assert.ok(buildings.cancelUpgrade(home));
  assert.equal(buildings.projects.size,0);
  assert.equal(home.completion,100);
  assert.deepEqual(stock,{Planks:20,"Wooden Shingles":20});
  assert.equal(buildings.upgradeHouse(store),false);
  home.npcTown="Town";
  assert.equal(buildings.upgradeHouse(home),false);
});

test("saved upgrade and new build resume without double charging, including the attached garden",()=>{
  let game=town();
  game.fields.create({u0:4,v0:4.375,u1:4.375,v1:4.75},"garden",undefined,game.home);
  game.buildings.upgradeHouse(game.home);
  game.buildings.place("cottage-3x4",4,5);
  run(game,4);
  game=reload(game);
  const home=game.buildings.buildings.find(b=>b.upgrade);
  assert.ok(home.garden);
  assert.equal(home.upgrade.materials,null);
  run(game,8);
  const direct=game.buildings.buildings.find(b=>b.type==="cottage-3x4");
  assert.equal(direct.construction.materials,null);
  game=reload(game);
  run(game,18);
  assert.equal(game.buildings.projects.size,0);
  assert.equal(game.fields.fields[0].house.type,"cottage-3x3");
  assert.deepEqual(game.buildings.buildings.find(b=>b.type==="storehouse").inventory.output,
    {Planks:10,"Wooden Shingles":10});
});

test("demolition releases builders during an upgrade",()=>{
  const game=town();
  game.buildings.upgradeHouse(game.home);
  run(game,2);
  assert.ok(game.home.upgrade.crew.size);
  game.buildings.demolish(game.home);
  assert.equal(game.buildings.projects.size,0);
  assert.ok(game.village.residents.every(p=>!p.buildTask && !p.home));
});

test("a cottage uses four winter heat units per household and still exposes unfuelled occupants to cold",()=>{
  const home={type:"cottage-4x4"},p={home},v={residents:[p,{home}],sites:[],heatReserve:12,note(){}};
  for(let i=0;i<3;i++)heatHouseholds(v,i);
  assert.equal(v.heatReserve,0);
  assert.equal(p.coldDays,0);
  heatHouseholds(v,3);
  assert.equal(p.coldDays,1);
  home.type="hovel-2x2";
  v.heatReserve=12;
  heatHouseholds(v,4);
  assert.equal(v.heatReserve,6);
});

test("townhouse construction and renovations resume with only one material charge",()=>{
  for(const renovate of [false,true]){
    let game=town();
    const type="townhouse-4x4-stone";
    const kit={Planks:12,"Wooden Shingles":12,"Cut Stone":10,"Wooden Furniture":4};
    Object.assign(game.stock,kit);
    let site;
    if(renovate){
      site=game.buildings.create("cottage-4x4-stone",4,5);
      assert.ok(game.buildings.upgradeHouse(site));
    }else{
      site=game.buildings.place(type,4,5);
      assert.ok(site);
    }
    run(game,5);
    assert.ok(site.completion>0 && site.completion<100);
    game=reload(game);
    const saved=game.buildings.buildings.find(b=>b.id===site.id);
    assert.equal((saved.upgrade??saved.construction).materials,null);
    assert.equal(saved.completion,site.completion);
    run(game,42);
    assert.equal(saved.type,type);
    assert.equal(saved.completion,100);
    assert.ok(game.population.forSite(saved).homes.includes(saved));
    assert.equal(BUILDINGS[saved.type].beds,8);
    const stock=game.buildings.buildings.find(b=>b.type==="storehouse").inventory.output;
    assert.deepEqual(stock,{Planks:renovate?4:0,"Wooden Shingles":renovate?2:0,
      "Cut Stone":renovate?2:0,"Wooden Furniture":0});
  }
});

test("one firewood heats a whole townhouse for four winter days",()=>{
  const home={type:"townhouse-3x4"};
  const residents=Array.from({length:7},()=>({home}));
  const v={residents,sites:[],heatReserve:12,note(){}};
  for(let day=0;day<4;day++)heatHouseholds(v,day);
  assert.equal(v.heatReserve,0);
  assert.ok(residents.every(p=>p.coldDays===0));
  heatHouseholds(v,4);
  assert.ok(residents.every(p=>p.coldDays===1));
});

test("the same garden changes style only at handover and retains its gate and harvest across saves",()=>{
  const game=town(),{home,fields,buildings,stock}=game;
  const garden=fields.create({u0:4,v0:4.375,u1:5,v1:5.125},"garden",undefined,home);
  Object.assign(garden,{care:.75,stock:.625,harvested:9});
  home.inventory.output.Vegetables=5;
  const gate=gardenFenceGate(garden,home).gate;
  const outline=fieldPoly(garden);
  const check=(plot,tier)=>{
    const layout=gardenLayout(plot,plot.house,1);
    assert.equal(layout.tier,tier);
    assert.equal(gardenStatus(plot,0).tier,tier);
    assert.deepEqual(layout.polygon,outline);
    assert.deepEqual(gardenFenceGate(plot,plot.house).gate,gate);
    assert.deepEqual([plot.care,plot.stock,plot.harvested,plot.house.inventory.output.Vegetables],[.75,.625,9,5]);
    if(tier===1)assert.ok(layout.rows.length);
    if(tier===2)assert.ok(layout.beds.length && !layout.ornament);
    if(tier===3){
      assert.equal(layout.beds.length,4);
      assert.equal(layout.paths.length,2);
      assert.deepEqual(layout.ornament,[4.5,4.75]);
    }
  };
  check(garden,1);
  assert.ok(buildings.upgradeHouse(home));
  run(game,2);
  check(garden,1);
  run(game,10);
  check(garden,2);
  assert.ok(buildings.upgradeHouse(home));
  assert.ok(buildings.cancelUpgrade(home));
  check(garden,2);
  Object.assign(stock,{"Cut Stone":2,"Wooden Furniture":2});
  assert.ok(buildings.upgradeHouse(home));
  run(game,3);
  const copy=reload(game);
  const saved=copy.fields.fields[0];
  check(saved,2);
  run(copy,15);
  check(saved,3);
  check(reload(copy).fields.fields[0],3);
});

test("new gardens follow the finished timber or stone house, including small and concave plots",()=>{
  for(const def of Object.values(BUILDINGS).filter(b=>b.housingTier>=2)){
    const {buildings,fields}=world();
    const house=buildings.create(def.id,4,4);
    const v=house.v1;
    const small=fields.create({u0:4,v0:v,u1:4.25,v1:v+.25},"garden",undefined,house);
    assert.ok(small);
    const layout=gardenLayout(small,house,3);
    assert.equal(layout.tier,def.housingTier);
    assert.ok(layout.beds.length);
    assert.equal(layout.ornament,null);
    const poly=[[4,v],[5,v],[5,v+.25],[4.25,v+.25],[4.25,v+.75],[4,v+.75]];
    const irregular=gardenLayout({poly},house,3);
    assert.equal(irregular.ornament,null);
    assert.deepEqual(irregular.polygon,poly);
  }
});
