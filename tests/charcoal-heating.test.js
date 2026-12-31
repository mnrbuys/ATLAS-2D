import test from "node:test";
import assert from "node:assert/strict";
import { heatHouseholds, HEAT_PER_CHARCOAL, HEAT_PER_FIREWOOD } from "../src/systems/heating.js";

const hovel = () => ({type:"hovel-2x2"});
const village = output => ({residents:[{home:hovel()}],sites:[{inventory:{output}}],heatReserve:0,note(){}});

test("a hearth burns charcoal when there is no firewood", () => {
  const v = village({Charcoal:1});
  heatHouseholds(v, 0);
  assert.equal(v.sites[0].inventory.output.Charcoal, 0);
  assert.equal(v.residents[0].coldDays, 0);
  assert.equal(v.heatReserve, HEAT_PER_CHARCOAL - 6);
});

test("firewood is burnt before charcoal", () => {
  const v = village({Firewood:1, Charcoal:1});
  heatHouseholds(v, 0);
  assert.deepEqual(v.sites[0].inventory.output, {Firewood:0, Charcoal:1});
  assert.equal(v.heatReserve, HEAT_PER_FIREWOOD - 6);
});

test("one charcoal keeps a hovel warm for four winter days", () => {
  const v = village({Charcoal:1});
  for (let day = 0; day < 4; day++) heatHouseholds(v, day);
  assert.equal(v.heatReserve, 0);
  assert.equal(v.residents[0].coldDays, 0);
  heatHouseholds(v, 4);
  assert.equal(v.residents[0].coldDays, 1);
});

test("a hearth with neither fuel goes cold", () => {
  const v = village({});
  heatHouseholds(v, 0);
  assert.equal(v.residents[0].coldDays, 1);
});
