import test from "node:test";
import assert from "node:assert/strict";
import {ChunkLayer, chunkBudget} from "../src/render/chunk-layer.js";

const pixi = {
  Container: class { addChild() {} removeChild() {} },
  Texture: {from: canvas => canvas},
  Sprite: class {
    position = {set() {}};
    destroy(options) { this.destroyed = options; }
  }
};
const wanted = (...keys) => new Map(keys.map(key => [key, [key]]));
const atlas = key => key + "/atlas";

function scene(cost) {
  let time = 0;
  const paints = [];
  const layer = () => new ChunkLayer(pixi, new pixi.Container(), key => {
    paints.push(key);
    time += cost;
    return {canvas: {}, width: 1, height: 1, left: 0, top: 0};
  }, 1);
  return {layer, paints, frame: () => chunkBudget(() => time)};
}

test("base and seasonal paints share a deadline and resume next frame", () => {
  const {layer, frame, paints} = scene(3);
  const base = layer(), spring = layer(), summer = layer();
  const draw = budget => [base, spring, summer].map(item =>
    item.sync(wanted("center"), 3, undefined, budget));
  assert.deepEqual(draw(frame()), [1, 1, 0]);
  assert.deepEqual(draw(frame()), [1, 1, 1]);
  assert.equal(paints.length, 3);
});

test("a slow paint keeps cache hits available and a pan drops obsolete work", () => {
  const {layer, frame, paints} = scene(20);
  const base = layer();
  base.sync(wanted("cached"));
  base.sync(null);
  assert.equal(base.sync(wanted("near", "far", "cached"), 3, undefined, frame()), 2);
  assert.equal(base.sync(wanted("new"), 3, undefined, frame()), 1);
  assert.deepEqual(paints, ["cached", "near", "new"]);
  assert.equal(base.inactive.size, 1);
});

test("fallback stays visible until replaced, then eviction and invalidation free textures", () => {
  const {layer, frame, paints} = scene(1);
  const base = layer();
  base.sync(wanted("a/atlas"));
  const old = base.active.get("a/atlas");
  const budget = frame();
  assert.equal(base.sync(wanted("a"), 0, atlas, budget), 0);
  assert.equal(base.active.get("a/atlas"), old);
  assert.equal(base.sync(wanted("a"), 1, atlas, budget), 1);
  const current = base.active.get("a");
  base.sync(null);
  assert.deepEqual(old.destroyed, {texture: true, textureSource: true});
  base.invalidate(["a"]);
  assert.deepEqual(current.destroyed, old.destroyed);
  assert.deepEqual(paints, ["a/atlas", "a"]);
});
