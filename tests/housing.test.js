import test from "node:test";
import assert from "node:assert/strict";
import { Biome } from "../src/config.js";
import { BUILDINGS, BuildingManager, buildingFootprint, entranceEdge } from "../src/systems/BuildingManager.js";
import { FieldManager } from "../src/systems/FieldManager.js";
import { Villagers } from "../src/systems/Villagers.js";
import { Calendar } from "../src/systems/Calendar.js";
import { makeFootpaths } from "../src/systems/Footpaths.js";
import { waitingReason } from "../src/systems/Construction.js";
import { cottageMaterials, materialPlan } from "../src/systems/Housing.js";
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

test("each timber and stone hovel upgrades on its original footprint in all eight orientations",()=>{
  const hovels=Object.values(BUILDINGS).filter(b=>b.housingTier===1);
  assert.equal(hovels.length,6);
  assert.equal(new Set(hovels.map(b=>b.upgradeTo)).size,6);
  for(const base of hovels){
    const next=BUILDINGS[base.upgradeTo];
    assert.equal(next.housingTier,2);
    assert.equal(next.beds,base.beds+2);
    assert.equal(next.workerCapacity,0);
    assert.equal(next.id.endsWith("-stone"),base.id.endsWith("-stone"));
    assert.equal(cottageMaterials(next.id).Planks-cottageMaterials(next.id,true).Planks,3);
    for(const diagonal of [true,false])for(let rotation=0;rotation<4;rotation++){
      const rect=type=>buildingFootprint(type,7,8,rotation,diagonal);
      const entrance=type=>entranceEdge({...rect(type),type,rotation});
      assert.deepEqual(rect(next.id),rect(base.id));
      assert.equal(entrance(base.id),entrance(next.id));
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
  assert.equal(buildings.upgradeHouse(home),false);
  assert.deepEqual(stock,{Planks:17,"Wooden Shingles":16});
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
  assert.equal(materialPlan(village,cottageMaterials("cottage-3x3",true)).missing,"2 Planks");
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
