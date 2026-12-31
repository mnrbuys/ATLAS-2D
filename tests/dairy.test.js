import test from "node:test";
import assert from "node:assert/strict";
import { MILK, MILK_PER_COW, milkHerds, milkingCows } from "../src/systems/Dairying.js";
import { LIVESTOCK, stockPasture } from "../src/systems/Livestock.js";
import { supplyWorkshops } from "../src/systems/Haulage.js";

const MATURE = LIVESTOCK["cow-pasture"].mature;
function pasture(cows = 4, type = "cow-pasture") {
  const field = {id:1, pastureType:type, u0:0, v0:0, u1:1, v1:1};
  stockPasture(field, 0, false);
  for (let i = 0; i < cows; i++) field.herd.push({born:-MATURE - i});
  return field;
}
const barn = (workRate = 1, output = {}) => ({type:"barn", workRate, workerCount:workRate ? 1 : 0, inventory:{input:{}, output}});

test("a staffed barn collects milk from healthy mature cows", () => {
  const field = pasture(4), shed = barn();
  field.herd.push({born:-10}); // a calf gives no milk
  assert.equal(milkingCows(field, 0), 4);
  milkHerds([field], [shed], 0, 3);
  assert.equal(shed.inventory.output[MILK], 4 * MILK_PER_COW * 3);
  assert.match(field.milkStatus, /4 cows in milk/);
});

test("fractions carry over between ticks and nothing is made without a herdsman", () => {
  const field = pasture(1), idle = barn(0);
  milkHerds([field], [idle], 0, 10);
  assert.deepEqual(idle.inventory.output, {});
  assert.match(field.milkStatus, /herdsman/);
  const shed = barn();
  for (let day = 0; day < 3; day++) milkHerds([field], [shed], day, day + 1);
  assert.equal(shed.inventory.output[MILK] ?? 0, 0);
  milkHerds([field], [shed], 3, 4);
  assert.equal(shed.inventory.output[MILK], 1);
});

test("hungry, recovering, sheep and NPC herds give no milk", () => {
  const hungry = pasture(4); hungry.hungry = true;
  const weak = pasture(2); weak.herd[0].hunger = .5;
  const sheep = pasture(4, "sheep-pasture");
  const npc = pasture(4); npc.npcTown = "York";
  const shed = barn();
  milkHerds([hungry, weak, sheep, npc], [shed], 0, 4);
  assert.equal(shed.inventory.output[MILK], 1);
  assert.match(hungry.milkStatus, /dried off/);
});

test("a full barn spills milk instead of overfilling", () => {
  const field = pasture(4), shed = barn(1, {Wool:59});
  milkHerds([field], [shed], 0, 8, 60);
  assert.equal(shed.inventory.output[MILK], 1);
  assert.match(field.milkStatus, /Barn full/);
});

test("the dairy fetches barn milk for cheese and storehouses leave it in the barn", () => {
  const defs = {
    barn:{role:"Storage", capacity:60, collectable:["Wool","Hides"]},
    storehouse:{role:"Storage", capacity:120},
    dairy:{recipe:{inputs:{[MILK]:2}, outputs:{Cheese:1}}, capacity:20},
  };
  const shed = {type:"barn", inventory:{input:{}, output:{[MILK]:5, Wool:2}}, workers:[]};
  const store = {type:"storehouse", inventory:{input:{}, output:{}}, workers:[{}]};
  const dairy = {type:"dairy", inventory:{input:{}, output:{}}, workers:[{}]};
  const village = {sites:[shed, store, dairy], workers:site => site.workers};
  const path = () => [[0,0],[1,1]];
  path.revision = 0;
  supplyWorkshops({villages:[village]}, path, 0, 1, defs);
  assert.equal(dairy.inventory.input[MILK], 4);
  assert.equal(shed.inventory.output[MILK], 1);
  assert.equal(store.inventory.output[MILK], undefined);
  assert.equal(store.inventory.output.Wool, 2);
});
