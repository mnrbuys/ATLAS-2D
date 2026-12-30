import test from "node:test";
import assert from "node:assert/strict";
import { world, run, reload } from "./settlement-fixture.js";
import { BUILDINGS, productionStatus } from "../src/systems/BuildingManager.js";
import { FLEECE_DAYS, readyToShear } from "../src/systems/Livestock.js";
import { advanceProduction } from "../src/systems/production.js";
import { goods } from "../src/systems/ResourceEconomy.js";

function staffed(game,type,x){
  const site=game.buildings.create(type,x,4);
  const village=game.population.forSite(site);
  Object.assign(village,{grace:500,portions:3000,heatReserve:5000});
  const worker=village.person("Male",24,"Baker",null);
  assert.ok(village.assign(worker,site));
  village.refresh();
  return site;
}
const plot={u0:4,v0:5,u1:5,v1:6};

test("a herdsman shears the breeding pair and haulers supply both workshops",()=>{
  const game=world(), barn=staffed(game,"barn",4);
  const weaver=staffed(game,"weaver",5), tailor=staffed(game,"tailor",6);
  const pasture=game.fields.create(plot,"sheep-pasture");
  pasture.allowSlaughter=false;
  run(game,65);
  assert.equal(pasture.herd.length,2);
  assert.ok(pasture.herd.every(a=>a.shornAt>0));
  assert.equal(barn.inventory.output.Wool,0);
  assert.equal(weaver.inventory.output.Cloth,0);
  assert.equal(tailor.inventory.output.Clothes,4);
});

test("saving a fleece in transit settles it once and preserves regrowth on transfer",()=>{
  const game=world();
  staffed(game,"barn",4);
  const pasture=game.fields.create(plot,"sheep-pasture");
  while(!pasture.shearingTask?.carrying && game.buildings.tick<15)run(game,.25);
  assert.ok(pasture.shearingTask?.carrying);
  const copy=reload(game);
  const barn=copy.buildings.buildings.find(b=>b.type==="barn");
  const field=copy.fields.fields[0];
  assert.equal(barn.inventory.output.Wool,2);
  run(copy,25);
  assert.equal(barn.inventory.output.Wool,4);
  const other=copy.fields.create({...plot,u0:5,u1:6},"sheep-pasture");
  assert.ok(copy.fields.transferAnimals(field,other,1));
  const sheep=other.herd[0], due=sheep.shornAt+FLEECE_DAYS;
  assert.ok(Number.isFinite(due));
  assert.ok(!readyToShear(other,due-.25));
  assert.equal(readyToShear(other,due),sheep);
  sheep.hunger=1;
  assert.ok(!readyToShear(other,due));
  sheep.hunger=0;
  sheep.born=due-1;
  assert.ok(!readyToShear(other,due));
});

test("farmers harvest flax through a granary and the weaver uses it without wool",()=>{
  const game=world();
  staffed(game,"small-farmhouse",4);
  const granary=game.buildings.create("granary",5,4);
  const weaver=staffed(game,"weaver",6);
  const field=game.fields.create({...plot,u1:4.5,v1:5.5});
  game.fields.changeCrop(field,"flax");
  field.stage="Ripe";
  run(game,55);
  assert.ok(field.delivered>0);
  assert.equal(granary.inventory.output.Flax,0);
  assert.equal(weaver.inventory.output.Cloth,field.delivered);
});

test("a surplus cow supplies the tailor directly and leaves the carcass for a butcher",()=>{
  const game=world(), barn=staffed(game,"barn",4), tailor=staffed(game,"tailor",5);
  const pasture=game.fields.create(plot,"cow-pasture");
  pasture.herd.push({born:-800},{born:-800},{born:-800});
  run(game,25);
  assert.equal(pasture.herd.length,4);
  assert.equal(barn.inventory.output.Carcasses,1);
  assert.equal(barn.inventory.output.Hides,0);
  assert.equal(tailor.inventory.output.Clothes,1);
});

test("hunters supply game and hides, and alternative inputs are spent one at a time",()=>{
  for(const item of ["Wool","Flax","Hides","Cloth","Clothes"])assert.ok(goods(BUILDINGS).includes(item));
  function producer(type){
    const {recipe,capacity}=BUILDINGS[type];
    const site={type,workRate:1,progress:0,activeDays:0,inventory:{input:{},output:{}}};
    return {site,...site.inventory,batch:(sources=[])=>advanceProduction(site,recipe,capacity,recipe.days,sources)};
  }
  const hunter=producer("hunters-lodge"), weaver=producer("weaver"), tailor=producer("tailor");
  hunter.batch();
  assert.deepEqual(hunter.output,{Game:1,Hides:1});
  assert.match(productionStatus(weaver.site),/Wool or Flax/);
  Object.assign(weaver.input,{Flax:1,Wool:1});
  weaver.batch();
  assert.equal(weaver.input.Flax+weaver.input.Wool,1);
  weaver.batch();
  weaver.batch();
  assert.equal(weaver.output.Cloth,2);
  tailor.batch([hunter.site]);
  assert.equal(hunter.output.Hides,0);
  tailor.batch([hunter.site,weaver.site]);
  assert.equal(weaver.output.Cloth,1);
  assert.equal(tailor.output.Clothes,2);
});

test("a full barn delays shearing until there is space for the entire fleece",()=>{
  const game=world(), barn=staffed(game,"barn",4);
  const pasture=game.fields.create(plot,"sheep-pasture");
  barn.inventory.output.Hides=BUILDINGS.barn.capacity-1;
  run(game,10);
  assert.ok(pasture.herd.every(a=>a.shornAt==null));
  barn.inventory.output.Hides--;
  run(game,15);
  assert.equal(barn.inventory.output.Wool,2);
  assert.equal(pasture.herd.filter(a=>a.shornAt!=null).length,1);
});

test("storehouses collect fibres and hides without taking butcher or grain stocks",()=>{
  const game=world(), {buildings}=game;
  const barn=buildings.create("barn",4,4), grain=buildings.create("small-granary",5,4);
  const store=staffed(game,"storehouse",6);
  Object.assign(barn.inventory.output,{Wool:2,Hides:1,Carcasses:1});
  Object.assign(grain.inventory.output,{Flax:2,Barley:6});
  run(game,25);
  assert.deepEqual(store.inventory.output,{Wool:2,Hides:1,Flax:2});
  assert.equal(barn.inventory.output.Carcasses,1);
  assert.equal(grain.inventory.output.Barley,6);
});
