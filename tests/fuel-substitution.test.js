import test from "node:test";
import assert from "node:assert/strict";
import { advanceProduction, resolveInputs } from "../src/systems/production.js";
import { shortfalls, supplyWorkshops, wanted } from "../src/systems/Haulage.js";

// Firewood and charcoal are both fuel: any recipe that burns firewood can
// burn charcoal instead, with firewood used first.
const bakery = {inputs:{Flour:2,Firewood:1},outputs:{Bread:3},days:4};
const shop = (input = {}) => ({inventory:{input,output:{}},progress:0,workRate:1,activeDays:0});
const store = output => ({inventory:{input:{},output}});

test("a firewood recipe bakes with delivered charcoal when it has no firewood", () => {
  const site = shop({Flour:2,Charcoal:1});
  advanceProduction(site, bakery, 20, 4);
  assert.deepEqual(site.inventory, {input:{Flour:0,Charcoal:0},output:{Bread:3}});
});

test("firewood is burned before charcoal", () => {
  const site = shop({Flour:2,Firewood:1,Charcoal:1});
  advanceProduction(site, bakery, 20, 4);
  assert.equal(site.inventory.input.Firewood, 0);
  assert.equal(site.inventory.input.Charcoal, 1);
});

test("without a path network the recipe draws charcoal from settlement stock", () => {
  const site = shop(), stock = store({Flour:4,Charcoal:3});
  advanceProduction(site, bakery, 20, 4, [stock]);
  assert.equal(site.inventory.output.Bread, 3);
  assert.equal(stock.inventory.output.Charcoal, 2);
  const both = store({Flour:2,Firewood:1,Charcoal:1});
  assert.deepEqual(resolveInputs(bakery, {}, [both]), [["Flour",2],["Firewood",1]]);
});

test("no fuel at all still stops the batch", () => {
  const site = shop({Flour:2});
  advanceProduction(site, bakery, 20, 4, [store({Flour:4})]);
  assert.deepEqual(site.inventory.output, {});
});

test("charcoal-only recipes do not accept firewood", () => {
  const bloomery = {inputs:{Ore:2,Charcoal:1},outputs:{"Iron Bloom":1},days:4};
  const site = shop({Ore:2,Firewood:1});
  advanceProduction(site, bloomery, 20, 4);
  assert.deepEqual(site.inventory.output, {});
});

test("charcoal producers count as suppliers for firewood recipes", () => {
  assert.deepEqual(wanted({recipe:bakery}), {Flour:2,Firewood:1,Charcoal:1});
  assert.deepEqual(wanted({recipe:{inputs:{Planks:2}}}), {Planks:2});
  assert.equal(wanted({}), null);
});

test("haulage treats firewood and charcoal as one fuel buffer", () => {
  const needs = shortfalls(shop({Flour:4}), bakery, 20);
  assert.deepEqual(needs.map(n => n.item), ["Firewood","Charcoal"]);
  assert.deepEqual(shortfalls(shop({Flour:4,Charcoal:2}), bakery, 20), []);
});

test("bakery workers fetch charcoal when the settlement has no firewood", () => {
  const defs = {
    bakery:{recipe:bakery,capacity:20},
    "charcoal-burner":{recipe:{inputs:{Logs:2},outputs:{Charcoal:2}},capacity:20},
    "firewood-yard":{recipe:{inputs:{Logs:2},outputs:{Firewood:8}},capacity:20},
  };
  const baker = {type:"bakery",inventory:{input:{Flour:4},output:{}},workers:[{}]};
  const burner = {type:"charcoal-burner",inventory:{input:{},output:{Charcoal:4}},workers:[]};
  const yard = {type:"firewood-yard",inventory:{input:{},output:{}},workers:[]};
  const village = {sites:[baker,burner,yard],workers:b => b.workers};
  const path = () => [[0,0],[1,1]];
  path.revision = 0;
  supplyWorkshops({villages:[village]}, path, 0, 1, defs);
  assert.equal(baker.inventory.input.Charcoal, 2);
  assert.equal(burner.inventory.output.Charcoal, 2);
  yard.inventory.output.Firewood = 8;
  baker.inventory.input.Charcoal = 0;
  supplyWorkshops({villages:[village]}, path, 1, 2, defs);
  assert.equal(baker.inventory.input.Firewood, 2);
  assert.equal(burner.inventory.output.Charcoal, 2);
});
