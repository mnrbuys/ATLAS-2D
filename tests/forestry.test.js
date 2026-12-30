import test from "node:test";
import assert from "node:assert/strict";
import { Biome } from "../src/config.js";
import { BuildingManager, BUILDINGS } from "../src/systems/BuildingManager.js";
import { FieldManager } from "../src/systems/FieldManager.js";
import { fieldCells, fieldContains, shapeFromPoly } from "../src/systems/field-shape.js";
import { fieldFences } from "../src/systems/FieldFences.js";
import { makeVegetationPainter } from "../src/render/vegetation.js";
import { plantingPlan, treeStage, WOODLOT, woodlotSummary } from "../src/systems/Forestry.js";
import { makeFootpaths } from "../src/systems/Footpaths.js";
import { Village } from "../src/systems/Villagers.js";
import { Calendar } from "../src/systems/Calendar.js";
import { serializeGame,applyGame } from "../src/systems/SaveGame.js";

const rect=(w=2,h=2)=>({u0:5,v0:5,u1:5+w/8,v1:5+h/8});
function world(biomeAt=()=>Biome.HAY_MEADOW) {
  const terrain={index:()=>0,land:[1],estuary:[0],channel:[0],biomeAt};
  const fields=new FieldManager(terrain);
  fields.fields=[];
  const buildings=new BuildingManager(terrain,fields);
  buildings.buildings=[];
  fields.setBuildingOverlap(rect=>buildings.overlaps(rect));
  const roadManager=Object.assign(new EventTarget(),{sections:[],placedRoads:[]});
  fields.path=makeFootpaths(buildings,roadManager,{}, {distance:()=>10},()=>true);
  const population={villages:[],near(){return this.villages[0];},forSite(){return this.villages[0];}};
  fields.population=population;
  return {fields,buildings,roadManager,population,calendar:new Calendar(),camera:{},
    baseline:{buildings:[],fields:[],sections:[],roads:new Set()}};
}
function staff(village,site) {
  const person={age:30,id:village.records.length+1,education:0,practice:{},parents:[],children:[],work:site};
  village.residents.push(person);
  village.records.push(person);
  village.staffing();
  return person;
}
function settlement() {
  const game=world();
  const {buildings,fields,population}=game;
  const lodge=buildings.create("forester",4.25,4),camp=buildings.create("logging-camp",5,4);
  const village=new Village("Ash", [lodge,camp],1);
  population.villages.push(village);
  const plot=fields.create(rect(),WOODLOT);
  return {...game,lodge,camp,village,plot,tree:plot.trees[0]};
}
function until(game,end) {
  const {fields,buildings}=game;
  while(fields.tick<end){
    fields.advance(Math.min(end,fields.tick+.25));
    buildings.advance(fields.tick);
  }
  game.calendar.restore(fields.tick);
}

test("150 covered cells, diagonal edges, land suitability and existing obstacles",()=>{
  const {fields,buildings}=world();
  assert.equal(fields.validate(rect(15,10),WOODLOT),"");
  assert.match(fields.validate(rect(15,11),WOODLOT),/150/);
  const diamond=shapeFromPoly([[6.25,5],[7.5,6.25],[6.25,7.5],[5,6.25]]);
  assert.ok(fieldCells(diamond).length>150);
  assert.match(fields.validate(diamond,WOODLOT),/150/);
  // A 16-by-16 bounding box, but only the planted area counts.
  const shape=shapeFromPoly([[6,5],[7,6],[6,7],[5,6]]);
  assert.equal(fields.validate(shape,WOODLOT),"");
  const small=shapeFromPoly([[5,5],[6,5],[6,5.5],[5.5,6],[5,6]]);
  const plot=fields.create(small,WOODLOT);
  assert.ok(plot.trees.every(t=>fieldContains(plot,...t.at)));
  assert.match(fields.validate(rect(),WOODLOT),/overlap/);
  assert.equal(buildings.create("forester",5,5),null);
  fields.demolish(plot);
  fields.setObstacles(()=> "Road");
  assert.equal(fields.validate(rect(),WOODLOT),"Road");
  for(const biome of [Biome.MARSH,Biome.CRAG,Biome.BLANKET_BOG,Biome.OAK_WOODLAND])
    assert.ok(world(()=>biome).fields.validate(rect(),WOODLOT));
});

test("species and maturity vary across one plot, including the exact maturity boundary",()=>{
  const {fields}=world(u=>u===5?Biome.HAY_MEADOW:Biome.MONTANE_GRASS);
  const plot=fields.create(rect(15,10),WOODLOT);
  assert.equal(plot.trees.length,25);
  for(const tree of plot.trees)tree.planted=0;
  assert.equal(woodlotSummary(plot,89.99).mature,0);
  const ash=plot.trees.filter(t=>t.species==="ash").length;
  assert.ok(ash>0 && ash<25);
  assert.equal(woodlotSummary(plot,90).mature,ash);
  assert.equal(woodlotSummary(plot,240).mature,25);
});

test("real footpaths, planting, growth, felling, delivery and automatic replanting",()=>{
  const game=settlement(),{tree,village,lodge,camp}=game;
  const cutter=staff(village,camp);
  until(game,10);
  assert.equal(tree.planted,null);
  assert.deepEqual(camp.inventory.output,{});
  staff(village,lodge);
  until(game,19);
  assert.equal(treeStage(tree,19),1);
  const first=tree.planted;
  until(game,first+89.9);
  assert.equal(cutter.farmTask??null,null);
  assert.deepEqual(camp.inventory.output,{});
  until(game,first+105);
  assert.equal(camp.inventory.output.Logs,4);
  assert.ok(tree.planted>first+90);
  until(game,first+215);
  assert.equal(camp.inventory.output.Logs,8);
});

test("no duplicate claims, passive logging or work above stock and capacity limits",()=>{
  const game=settlement(),{tree,village,camp}=game;
  const workers=[staff(village,camp),staff(village,camp)];
  tree.planted=0;
  village.stockTargets={Logs:12};
  camp.inventory.output.Logs=10;
  until(game,100);
  assert.equal(treeStage(tree,100),5);
  village.stockTargets={};
  camp.inventory.output.Logs=BUILDINGS[camp.type].capacity-1;
  until(game,105);
  assert.equal(treeStage(tree,105),5);
  camp.inventory.output.Logs=0;
  camp.productionPaused=true;
  until(game,111);
  assert.ok(workers.every(w=>!w.farmTask));
  camp.productionPaused=false;
  until(game,112);
  assert.equal(workers.filter(w=>w.farmTask).length,1);
  until(game,130);
  assert.equal(camp.inventory.output.Logs,4);
  assert.equal(tree.planted,null);
});

test("no planting through blocked routes and no stale task after demolition",()=>{
  const game=settlement(),{fields,plot,lodge,village,tree}=game;
  const farmer=staff(village,lodge);
  const path=fields.path;
  fields.path=()=>[];
  until(game,6);
  assert.equal(tree.planted,null);
  fields.path=path;
  until(game,6.25);
  assert.equal(farmer.farmTask.field,plot);
  fields.demolish(plot);
  assert.equal(farmer.farmTask,null);
});

test("save during a timber delivery restores one recoverable load and no extra logs",()=>{
  const game=settlement(),{village,camp,tree}=game;
  const worker=staff(village,camp);
  tree.planted=0;
  until(game,90);
  while(!worker.farmTask?.load && game.fields.tick<110)until(game,game.fields.tick+.25);
  assert.ok(tree.felled);
  const save=JSON.parse(JSON.stringify(serializeGame(game)));
  const loaded=world();
  assert.deepEqual(applyGame(save,loaded),[]);
  const site=loaded.buildings.buildings.find(s=>s.type==="logging-camp");
  assert.equal(loaded.fields.fields[0].trees[0].felled,true);
  until(loaded,140);
  assert.deepEqual(site.inventory.output,{Logs:4});
  assert.equal(loaded.fields.fields[0].trees[0].planted,null);
});

test("a paused lodge stops planting and blocked paths are retried in bounded groups",()=>{
  const game=settlement(),{fields,buildings,lodge,village,plot}=game;
  fields.demolish(plot);
  const forest=fields.create(rect(15,10),WOODLOT);
  const worker=staff(village,lodge);
  assert.ok(buildings.setProductionPaused(lodge,true));
  until(game,10);
  assert.equal(woodlotSummary(forest,10).vacant,25);
  assert.ok(buildings.setProductionPaused(lodge,false));
  const visited=new Set();
  fields.path=(_,to)=>{visited.add(to);return [];};
  until(game,11);
  assert.equal(visited.size,2);
  until(game,12);
  assert.equal(visited.size,4);
  assert.ok(!worker.farmTask);
});

test("scatter is stable, remains inside the polygon and creates no fence or gates",()=>{
  const {fields}=world();
  const plot=fields.create(rect(15,10),WOODLOT);
  assert.deepEqual(plot.trees,plantingPlan(plot,fields.terrain));
  assert.ok(plot.trees.every(t=>fieldContains(plot,...t.at)));
  for(const axis of [0,1])assert.ok(new Set(plot.trees.map(t=>t.at[axis])).size>20);
  const permits=fieldFences([plot],()=>assert.fail("No gate required"));
  for(let i=40;i<55;i++)assert.equal(permits(i,39,i,40),true);
});

const sample=()=>[{id:"distant",at:[6.5,5]},{id:"near",at:[5.7,4.35]}];
test("nearest mode ranks wild and managed mature trees together and respects changes before felling",()=>{
  const game=settlement(),{village,camp,tree,fields}=game;
  fields.wildTimber.sample=sample;
  tree.planted=0;
  until(game,90);
  const cutter=staff(village,camp);
  until(game,90.25);
  assert.equal(cutter.farmTask.tree.id,"near");
  camp.plotsOnly=true;
  until(game,105);
  assert.equal(fields.wildTimber.removed.size,0);
  assert.equal(tree.planted,null);
  assert.equal(camp.inventory.output.Logs,4);
  camp.plotsOnly=false;
  fields.demolish(game.plot);
  until(game,140);
  assert.equal(camp.inventory.output.Logs,12);
  assert.equal(fields.wildTimber.removed.size,2);
  assert.equal(fields.wildTimber.pending.size,0);
});

test("two camps in open terrain cannot take the same wild tree, including after reloading a delivery",()=>{
  const game=settlement(),{buildings,village,camp,fields,plot}=game;
  fields.demolish(plot);
  const second=buildings.create("logging-camp",6,4);
  village.sites.push(second);
  const wild=fields.wildTimber;
  wild.sample=()=>[sample()[1],{id:"far",at:[21,8]}];
  let invalidated=0;
  wild.invalidate=()=>invalidated++;
  staff(village,camp);
  staff(village,second);
  until(game,.25);
  assert.equal(wild.claims.size,1);
  while(!wild.pending.size && fields.tick<20)until(game,fields.tick+.25);
  assert.equal(invalidated,1);
  assert.ok(wild.pending.has("near"));
  second.plotsOnly=true;
  const saved=JSON.parse(JSON.stringify(serializeGame(game)));
  const loaded=world();
  loaded.fields.wildTimber.sample=wild.sample;
  assert.deepEqual(applyGame(saved,loaded),[]);
  const camps=loaded.buildings.buildings.filter(b=>b.type==="logging-camp");
  assert.deepEqual(camps.map(c=>c.plotsOnly),[false,true]);
  until(loaded,60);
  assert.deepEqual(camps.map(c=>c.inventory.output.Logs??0),[4,0]);
  assert.equal(loaded.fields.wildTimber.pending.size,0);
  const again=world();
  again.fields.wildTimber.sample=wild.sample;
  assert.deepEqual(applyGame(serializeGame(loaded),again),[]);
  until(again,100);
  assert.equal(again.buildings.buildings.find(b=>b.type==="logging-camp").inventory.output.Logs,4);
});

test("terrain timber sampling is independent of season and skips cut trees, roads and occupied land",()=>{
  const terrain={index:()=>0,land:[1],estuary:[0],lake:[0],coast:[100],hillshade:[0],
    elevation:[.25],biomeAt:()=>Biome.OAK_WOODLAND};
  const removed=new Map(),roads={distance:()=>100};
  const paint=makeVegetationPainter(terrain,{distance:()=>100},{},roads,removed);
  const scan=(season,occupied)=>paint(null,[0,0,90,100],0,null,season,occupied);
  const trees=scan("summer");
  assert.ok(trees.length>5);
  assert.deepEqual(scan("winter"),trees);
  removed.set(trees[0].id,trees[0].at);
  assert.deepEqual(scan("spring"),trees.slice(1));
  assert.deepEqual(scan("summer",()=>true),[]);
  roads.distance=()=>0;
  assert.deepEqual(scan("autumn"),[]);
});

test("old saves retain timber, ages and plots-only policy when regimented rows are scattered",()=>{
  const game=settlement();
  game.fields.demolish(game.plot);
  game.fields.create(rect(10,10),WOODLOT);
  const save=serializeGame(game);
  const plot=save.fields[0];
  delete plot.scattered;
  delete save.wildTimber;
  delete save.buildings.find(b=>b.type==="logging-camp").plotsOnly;
  plot.trees=Array.from({length:25},(_,i)=>({species:"ash",days:90,planted:i,
    at:[5.0625+(i%5)/4,5.0625+Math.floor(i/5)/4]}));
  plot.trees[1].felled=true;
  const loaded=world();
  assert.deepEqual(applyGame(save,loaded),[]);
  const trees=loaded.fields.fields[0].trees;
  assert.equal(trees.length,25);
  assert.equal(trees.filter(t=>t.felled).length,1);
  assert.deepEqual(trees.map(t=>t.planted),plot.trees.map(t=>t.planted));
  assert.notDeepEqual(trees[0].at,plot.trees[0].at);
  assert.equal(loaded.buildings.buildings.find(b=>b.type==="logging-camp").plotsOnly,true);
});
