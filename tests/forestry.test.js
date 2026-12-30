import test from "node:test";
import assert from "node:assert/strict";
import { Biome } from "../src/config.js";
import { BuildingManager, BUILDINGS } from "../src/systems/BuildingManager.js";
import { FieldManager } from "../src/systems/FieldManager.js";
import { fieldCells, fieldContains, shapeFromPoly } from "../src/systems/field-shape.js";
import { treeStage, WOODLOT, woodlotSummary } from "../src/systems/Forestry.js";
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

test("100 covered cells, diagonal edges, land suitability and existing obstacles",()=>{
  const {fields,buildings}=world();
  assert.equal(fields.validate(rect(10,10),WOODLOT),"");
  assert.match(fields.validate(rect(10,11),WOODLOT),/100/);
  const diamond=shapeFromPoly([[6,5],[7,6],[6,7],[5,6]]);
  assert.ok(fieldCells(diamond).length>100);
  assert.match(fields.validate(diamond,WOODLOT),/100/);
  // A 12-by-12 bounding box, but only the planted area counts.
  const shape=shapeFromPoly([[5.75,5],[6.5,5.75],[5.75,6.5],[5,5.75]]);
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
  const plot=fields.create(rect(10,10),WOODLOT);
  assert.equal(plot.trees.length,25);
  for(const tree of plot.trees)tree.planted=0;
  assert.equal(woodlotSummary(plot,89.99).mature,0);
  assert.equal(woodlotSummary(plot,90).mature,20);
  assert.equal(woodlotSummary(plot,240).mature,25);
});

test("real gate routes, planting, growth, felling, delivery and automatic replanting",()=>{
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
  const forest=fields.create(rect(10,10),WOODLOT);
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
