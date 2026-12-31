import test from "node:test";
import assert from "node:assert/strict";
import { storageStatus } from "../src/systems/storage-status.js";

const site = (type, output = {}, workerCount = 0) => ({type, workerCount, inventory:{input:{}, output}});

test("an unstaffed storehouse says why it is not storing anything", () => {
  assert.equal(storageStatus(site("storehouse"), {capacity:120}), "Idle · Assign a storekeeper to collect goods · 0 / 120");
  assert.equal(storageStatus(site("small-storehouse", {Planks:4}, 1), {capacity:30}), "Storing · 4 / 30");
  assert.equal(storageStatus(site("small-storehouse", {}, 1), {capacity:30}), "Storekeeper collecting surplus goods · 0 / 30");
  assert.equal(storageStatus(site("small-storehouse", {Stone:30}, 1), {capacity:30}), "Full · 30 / 30");
});

test("barns and granaries report their stock instead of a missing recipe", () => {
  assert.match(storageStatus(site("barn"), {capacity:60}), /Assign a herdsman/);
  assert.equal(storageStatus(site("barn", {"Raw Milk":3, Wool:2}, 1), {capacity:60}), "Holds milk, wool, hides and carcasses · 5 / 60");
  assert.equal(storageStatus(site("granary", {"Wheat Grain":10.6}), {capacity:60}), "Storing · 10 / 60");
});
