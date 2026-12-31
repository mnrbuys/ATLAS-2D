import test from "node:test";
import assert from "node:assert/strict";
import { RESTOCK_DAYS, restockPastures, stockPasture, tendPastures, herdSummary, STARVATION_DAYS } from "../src/systems/Livestock.js";

const plot = (pastureType, u0 = 0, extra = {}) => ({pastureType, u0, v0:0, u1:u0+4, v1:4, grass:0, hay:0, herd:[], pregnancies:[], ...extra});
// Two settlements split at u = 100.
const population = {near:(u) => u < 100 ? "west" : "east"};

test("a settlement that loses every cow gets a breeding pair after a month", () => {
  const field = plot("cow-pasture");
  restockPastures([field], population, 10);
  assert.equal(field.restockAt, 10 + RESTOCK_DAYS);
  assert.match(herdSummary(field, 10), /drover will bring a breeding pair in 30 days/);
  restockPastures([field], population, 10 + RESTOCK_DAYS - 1);
  assert.equal(field.herd.length, 0);
  restockPastures([field], population, 10 + RESTOCK_DAYS);
  assert.equal(field.herd.length, 2);
  assert.equal(field.restockAt, undefined);
  assert.match(herdSummary(field, 10 + RESTOCK_DAYS), /2 cattle · 2 mature/);
});

test("starved-out herds are replaced through the normal pasture update", () => {
  const field = plot("cow-pasture", 0, {grass:0, hay:0});
  stockPasture(field, 0);
  field.grass = 0;
  tendPastures([field], population, 0, STARVATION_DAYS + 1);
  assert.equal(field.herd.length, 0);
  assert.ok(field.starved >= 2);
  assert.ok(Number.isFinite(field.restockAt));
  field.grass = 1000;
  tendPastures([field], population, STARVATION_DAYS + 1, field.restockAt);
  assert.equal(field.herd.length, 2);
});

test("no pair while any animal of that kind survives in the settlement", () => {
  const empty = plot("cow-pasture"), kept = plot("cow-pasture", 10, {herd:[{born:0}]});
  restockPastures([empty, kept], population, 0);
  restockPastures([empty, kept], population, RESTOCK_DAYS * 3);
  assert.equal(empty.herd.length, 0);
  assert.equal(empty.restockAt, undefined);
  assert.match(herdSummary(empty, 0), /Transfer animals here/);
});

test("only one pasture per kind and settlement is restocked", () => {
  const a = plot("sheep-pasture"), b = plot("sheep-pasture", 10), c = plot("cow-pasture", 20);
  restockPastures([a, b, c], population, 0);
  restockPastures([a, b, c], population, RESTOCK_DAYS);
  assert.equal(a.herd.length, 2);
  assert.equal(b.herd.length, 0);
  assert.equal(c.herd.length, 2);
  restockPastures([a, b, c], population, RESTOCK_DAYS * 2);
  assert.equal(b.herd.length, 0);
});

test("settlements are restocked independently; NPC and unassigned plots are ignored", () => {
  const west = plot("cow-pasture", 0), east = plot("cow-pasture", 200, {herd:[{born:0}]});
  const npc = plot("cow-pasture", 300, {npcTown:true}), bare = plot("pasture", 50);
  restockPastures([west, east, npc, bare], population, 0);
  restockPastures([west, east, npc, bare], population, RESTOCK_DAYS);
  assert.equal(west.herd.length, 2);
  assert.equal(npc.herd.length, 0);
  assert.equal(bare.herd.length, 0);
  assert.equal(npc.restockAt, undefined);
});

test("moving animals back in cancels a pending delivery", () => {
  const field = plot("cow-pasture");
  restockPastures([field], population, 0);
  field.herd.push({born:0});
  restockPastures([field], population, 5);
  assert.equal(field.restockAt, undefined);
});
