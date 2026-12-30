import assert from "node:assert/strict";
import { Biome } from "../src/config.js";
import { BuildingManager } from "../src/systems/BuildingManager.js";
import { FieldManager } from "../src/systems/FieldManager.js";
import { Villagers } from "../src/systems/Villagers.js";
import { Calendar } from "../src/systems/Calendar.js";
import { makeFootpaths } from "../src/systems/Footpaths.js";
import { serializeGame, applyGame } from "../src/systems/SaveGame.js";

export function world(){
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

export function town(){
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

export function run(game,days) {
  const end=game.buildings.tick+days;
  while(game.buildings.tick<end)game.population.advance(Math.min(end,game.buildings.tick+.25));
  game.calendar.restore(end);
}

export function reload(game){
  const data=JSON.parse(JSON.stringify(serializeGame(game)));
  const copy=world();
  assert.deepEqual(applyGame(data,copy),[]);
  return copy;
}
