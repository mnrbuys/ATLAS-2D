import test from "node:test";
import assert from "node:assert/strict";
import { RESOURCE_ICONS, RESOURCE_ORDER, compareResources, settlementStock } from "../src/ui/resource-icons.js";
import { BUILDINGS } from "../src/systems/BuildingManager.js";

test("every good made or used by a building has its own thumbnail", () => {
  const goods = new Set(["Wheat Grain", "Barley", "Carcasses", "Hides"]);
  for (const def of Object.values(BUILDINGS)) {
    for (const item of Object.keys(def.recipe?.inputs ?? {})) goods.add(item);
    for (const item of Object.keys(def.recipe?.outputs ?? {})) goods.add(item);
  }
  const missing = [...goods].filter(item => !RESOURCE_ICONS[item]);
  assert.deepEqual(missing, []);
  for (const item of goods) assert.ok(RESOURCE_ORDER.includes(item), item + " has a display position");
});

test("settlement stock counts finished buildings of the player's settlement only", () => {
  const village = {sites: [
    {inventory: {output: {Logs: 4, Planks: 2.6}}},
    {inventory: {output: {Logs: 3, Bread: 0}}},
    {construction: {}, inventory: {output: {Logs: 50}}},
    {npcTown: true, inventory: {output: {Logs: 99}}},
    {inventory: {input: {Flour: 5}, output: {}}},
    {},
  ]};
  const stock = settlementStock(village);
  assert.deepEqual([...stock], [["Logs", 7], ["Planks", 2]]);
  assert.equal(settlementStock(null).size, 0);
});

test("goods are listed from harvest through food, timber and metal", () => {
  const sorted = ["Tools", "Logs", "Bread", "Wheat Grain", "Mystery"].sort(compareResources);
  assert.deepEqual(sorted, ["Wheat Grain", "Bread", "Logs", "Tools", "Mystery"]);
});
