import test from "node:test";
import assert from "node:assert/strict";
import { BUILDINGS } from "../src/systems/BuildingManager.js";

test("only the barn's herdsman produces Raw Milk; the dairy still turns it into cheese", () => {
  assert.equal(BUILDINGS["cow-pasture"].recipe, null);
  const makers = Object.values(BUILDINGS).filter(def => def.recipe?.outputs?.["Raw Milk"]);
  assert.deepEqual(makers, []);
  assert.deepEqual(BUILDINGS.dairy.recipe.inputs, {"Raw Milk":2});
  assert.deepEqual(BUILDINGS.dairy.recipe.outputs, {Cheese:1});
});
