import test from "node:test";
import assert from "node:assert/strict";
import {TextureBudget, TextureCache, ChunkPool, textureProfile} from "../src/render/texture-budget.js";
import {ChunkLayer} from "../src/render/chunk-layer.js";

function texture(size = 512) {
  return {
    source: {pixelWidth: size, pixelHeight: size},
    destroy(source) {
      assert.equal(source, true);
      assert.equal(this.destroyed, undefined);
      this.destroyed = true;
    }
  };
}

test("device hints reduce chunk resolution and DPR only on constrained devices", () => {
  assert.equal(textureProfile({deviceMemory: 4}).scale, .75);
  assert.equal(textureProfile({hardwareConcurrency: 2}).dpr, 1.5);
  assert.equal(textureProfile({deviceMemory: 8, hardwareConcurrency: 4}).scale, 1);
  assert.equal(textureProfile({}).limit, 192 * 1048576);
});

test("shared building users survive pressure until the final release", () => {
  const memory = new TextureBudget({limit: 0});
  const cache = new TextureCache(memory);
  const model = cache.acquire("mill", () => ({texture: texture()}));
  assert.equal(cache.acquire("mill", assert.fail), model);
  memory.release(model.texture);
  memory.trim();
  assert.equal(memory.stats().textureMiB, 1);
  memory.release(model.texture);
  memory.trim();
  assert.equal(cache.items.size, 0);
  assert.equal(model.texture.destroyed, true);
  assert.equal(memory.stats().textureMiB, 0);
});

test("eviction follows last release across painters and respects reuse", () => {
  const memory = new TextureBudget({limit: 1048576});
  const a = new TextureCache(memory), b = new TextureCache(memory);
  const create = () => ({texture: texture()});
  const first = a.acquire(1, create), second = b.acquire(1, create);
  memory.release(first.texture);
  memory.release(second.texture);
  memory.release(a.acquire(1, assert.fail).texture);
  memory.trim();
  assert.equal(second.texture.destroyed, true);
  assert.equal(a.items.size, 1);
  assert.equal(memory.stats().peakTextureMiB, 2);
});

test("long pan across base and season layers bounds idle storage and reuses detached objects", () => {
  const memory = new TextureBudget({limit: 4 * 1048576});
  const pool = new ChunkPool();
  let sprites = 0, canvases = 0;
  const pixi = {
    Container: class { addChild() {} removeChild() {} },
    Texture: {from: () => texture(), EMPTY: {}},
    Sprite: class {
      constructor() { sprites++; }
      position = {set() {}};
      destroy() {}
    }
  };
  const makeLayer = () => new ChunkLayer(pixi, new pixi.Container(), () => {
    const canvas = pool.canvases.pop() ?? {id: ++canvases};
    canvas.width = canvas.height = 512;
    return {canvas, width: 512, height: 512, left: 0, top: 0};
  }, 16, memory, pool);
  const layers = [makeLayer(), makeLayer()];
  for (let i = 0; i < 1000; i++) {
    for (const layer of layers) layer.sync(new Map([[i, [i]]]));
    memory.trim();
    assert.ok(memory.stats().textureMiB <= 4);
    for (const layer of layers) assert.equal(layer.active.get(i).texture.destroyed, undefined);
  }
  assert.equal(memory.stats().textureEvictions, 1996);
  assert.equal(sprites, 6);
  assert.equal(canvases, 6);
  for (const layer of layers) {
    layer.invalidate(layer.active.keys());
    layer.invalidate(layer.inactive.keys());
  }
  assert.equal(memory.bytes, 0);
  assert.equal(pool.canvases.length, 4);
  assert.ok(pool.canvases.every(canvas => canvas.width === 0));
});
