import test from "node:test";
import assert from "node:assert/strict";
import { world, run, reload } from "./settlement-fixture.js";
import { ORCHARD, FRUIT, harvestAt, orchardPlan, orchardSummary } from "../src/systems/Orchards.js";
import { BUILDINGS } from "../src/systems/BuildingManager.js";
import { fieldContains, shapeFromPoly } from "../src/systems/field-shape.js";
import { goods } from "../src/systems/ResourceEconomy.js";

const plot={u0:4,v0:5,u1:5,v1:6};
function orchardGame(crop,workers=2){
  const game=world(), {fields,buildings,population}=game;
  const farm=buildings.create("small-farmhouse",4,4);
  const bin=buildings.create("granary",5,4);
  const village=population.forSite(farm);
  Object.assign(village,{grace:4000,portions:8000,heatReserve:8000});
  const staff=()=>{
    const farmer=village.person("Male",24,"Baker",null);
    assert.ok(village.assign(farmer,farm));
    village.refresh();
    return farmer;
  };
  for(let i=0;i<workers;i++)staff();
  const field=fields.create(plot,ORCHARD);
  if(crop)assert.ok(fields.chooseFruit(field,crop));
  return {...game,farm,bin,village,staff,field};
}

test("orchards use the field placement checks and keep planting spots inside an irregular plot",()=>{
  const {fields,buildings}=world();
  assert.match(fields.validate(plot,ORCHARD),/Farmhouse/);
  buildings.create("farmhouse",4,4);
  const shape=shapeFromPoly([[4,5],[6,5],[6,5.5],[5.5,6],[5,6],[5,7],[4,7]]);
  const field=fields.create(shape,ORCHARD);
  assert.ok(field.trees.length>5);
  for(const {at} of field.trees)assert.ok(fieldContains(field,...at));
  assert.deepEqual(field.trees,orchardPlan(shape));
  assert.equal(fields.create(plot),null);
  assert.equal(fields.create(plot,ORCHARD),null);
  assert.ok(orchardPlan({...plot,u1:4.25}).length>1);
});

test("a selected variety needs farmers, and interrupted planting survives a save",()=>{
  const game=orchardGame(null,0), {fields,field,staff}=game;
  assert.equal(fields.chooseFruit(field,"wheat"),false);
  assert.ok(fields.chooseFruit(field,"apple"));
  run(game,15);
  assert.equal(orchardSummary(field,15).planted,0);
  staff();
  while(!field.trees.some(t=>t.planted!=null) && fields.tick<35)run(game,.25);
  const first=field.trees[0].planted;
  assert.ok(first>15);
  const copy=reload(game);
  run(copy,45);
  const restored=copy.fields.fields[0];
  assert.equal(restored.trees[0].planted,first);
  assert.ok(restored.trees.every(t=>t.planted>=first));
  assert.equal(restored.delivered,0);
});

for(const [crop,kind] of Object.entries(FRUIT)){
  test(kind.name+" trees mature, produce one annual crop, and feed villagers",()=>{
    const game=orchardGame(crop), {field,bin,village}=game;
    const first=kind.years*360+(kind.month-1)*30;
    run(game,first-1);
    assert.equal(field.produce+field.delivered,0);
    assert.equal(orchardSummary(field,first-1).ripe,0);
    assert.equal(orchardSummary(field,first).ripe,field.trees.length);
    run(game,55);
    const yieldPerYear=kind.yield*field.trees.length;
    assert.equal(bin.inventory.output[kind.product],yieldPerYear);
    assert.equal(field.produce,0);
    assert.ok(goods(BUILDINGS).includes(kind.product));
    run(game,360);
    assert.equal(bin.inventory.output[kind.product],2*yieldPerYear);
    village.portions=0;
    assert.ok(village.eat());
    assert.equal(bin.inventory.output[kind.product],2*yieldPerYear-1);
  });
}

test("a late sapling waits until the following season, and unpicked fruit expires",()=>{
  const tree={planted:151};
  assert.equal(harvestAt(tree,FRUIT.cherry,870),1230);
  assert.equal(harvestAt(tree,FRUIT.cherry,1289),1230);
  assert.equal(harvestAt(tree,FRUIT.cherry,1290),1590);
});

test("full storage, a save during delivery and replanting cannot duplicate fruit",()=>{
  const game=orchardGame("cherry"), {bin,field,fields}=game;
  bin.inventory.output.Barley=BUILDINGS.granary.capacity;
  run(game,897);
  const count=field.trees.length*FRUIT.cherry.yield;
  assert.equal(field.produce,count);
  assert.equal(fields.chooseFruit(field,"pear"),false);
  bin.inventory.output.Barley=0;
  while(![...field.tasks].some(t=>t.action==="Carrying") && fields.tick<920)run(game,.25);
  assert.ok([...field.tasks].some(t=>t.action==="Carrying"));
  const copy=reload(game);
  run(copy,40);
  const restored=copy.fields.fields[0], store=copy.buildings.buildings.find(b=>b.type==="granary");
  assert.equal(store.inventory.output.Cherries,count);
  assert.equal(restored.delivered,count);
  assert.ok(copy.fields.chooseFruit(restored,"pear"));
  assert.ok(restored.trees.every(t=>t.planted==null));
  run(copy,40);
  assert.equal(restored.delivered,0);
  assert.equal(store.inventory.output.Cherries,count);
});

test("an orchard survives loss of its farmhouse and demolition cancels outstanding jobs",()=>{
  const game=orchardGame("apple");
  run(game,33);
  game.buildings.demolish(game.farm);
  run(game,1);
  const copy=reload(game);
  assert.equal(copy.fields.fields[0].trees.length,game.field.trees.length);
  assert.ok(!copy.fields.fields[0].farmhouse);
  const other=orchardGame("pear");
  run(other,1);
  assert.equal(other.field.tasks.size,2);
  other.fields.demolish(other.field);
  assert.equal(other.field.tasks.size,0);
  assert.ok(other.village.workers(other.farm).every(p=>!p.farmTask));
});
