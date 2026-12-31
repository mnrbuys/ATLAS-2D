// Always allow one strip to make progress. Base and seasonal layers
// share the same deadline, including when resuming a partial surface.
export function chunkBudget(now = () => performance.now(), milliseconds = 5) {
  const deadline = now() + milliseconds;
  let started = false;
  return {
    installed: false,
    take() {
      if (started && now() >= deadline) return false;
      started = true;
      return true;
    }
  };
}

export class ChunkLayer {
  constructor(pixi, parent, makeSurface, unusedLimit, memory, pool) {
    this.memory = memory;
    this.pool = pool;
    this.pixi = pixi;
    this.container = new pixi.Container();
    this.makeSurface = makeSurface;
    this.unusedLimit = unusedLimit;
    this.active = new Map();
    this.inactive = new Map();
    parent.addChild(this.container);
  }

  cancelPaint() {
    this.pool.paint.steps.return();
    this.pool.paint = null;
  }

  invalidate(keys) {
    for (const key of keys) {
      if (this.pool?.paint?.layer === this && this.pool.paint.key === key) this.cancelPaint();
      const active = this.active.get(key);
      const sprite = active ?? this.inactive.get(key);
      if (!sprite) continue;
      if (active) this.container.removeChild(sprite);
      this.active.delete(key);
      if (this.memory) {
        if (active) this.memory.release(sprite.texture);
        this.memory.evict(sprite.texture);
      } else {
        this.inactive.delete(key);
        sprite.destroy({texture: true, textureSource: true});
      }
    }
  }

  sync(wanted, buildLimit = 3, fallbackKey, budget = chunkBudget()) {
    this.container.visible = Boolean(wanted);
    // The ground and river painters share scratch rasters. Only one
    // unfinished surface can own them across all tiers and seasons.
    const job = this.pool?.paint;
    if (job?.layer === this && (!buildLimit || !wanted?.has(job.key))) this.cancelPaint();
    let fallbacks;
    if (wanted && fallbackKey) {
      for (const key of wanted.keys()) {
        if (this.active.has(key)) continue;
        const alternate = fallbackKey(key);
        if (this.active.has(alternate)) (fallbacks ??= new Set()).add(alternate);
      }
    }
    let built = 0;
    for (const [key, sprite] of this.active) {
      if (wanted?.has(key) || fallbacks?.has(key)) continue;
      this.container.removeChild(sprite);
      this.active.delete(key);
      this.inactive.set(key, sprite);
      this.memory?.release(sprite.texture);
    }
    for (const [key, location] of wanted ?? []) {
      if (this.active.has(key)) continue;
      let sprite = this.inactive.get(key);
      if (sprite) {
        this.memory?.retain(sprite.texture);
        this.inactive.delete(key);
      } else {
        if (built >= buildLimit) continue;
        const painting = this.pool?.paint;
        if (painting && (painting.layer !== this || painting.key !== key)) continue;
        if (!budget.take()) continue;
        let surface = painting?.steps ?? this.makeSurface(...location);
        if (surface.next) {
          let result;
          do { result = surface.next(); } while (!result.done && budget.take());
          if (!result.done) {
            this.pool.paint = {layer:this, key, steps:surface};
            continue;
          }
          this.pool.paint = null;
          surface = result.value;
        }
        built++;
        const texture = this.pixi.Texture.from(surface.canvas, true);
        sprite = this.pool?.sprites.pop() ?? new this.pixi.Sprite(texture);
        sprite.texture = texture;
        const canvas = surface.canvas;
        this.memory?.track(texture, () => {
          this.inactive.delete(key);
          if (this.pool) this.pool.recycle(sprite, canvas, this.pixi.Texture.EMPTY);
          else sprite.destroy({texture: true, textureSource: true});
        });
        if (surface.plants) sprite.plants = surface.plants;
        if (surface.grass) sprite.grass = surface.grass;
        sprite.position.set(surface.left, surface.top);
        sprite.width = surface.width;
        sprite.height = surface.height;
      }
      const alternate = fallbackKey?.(key);
      const previous = this.active.get(alternate);
      if (previous) {
        this.container.removeChild(previous);
        this.active.delete(alternate);
        this.inactive.set(alternate, previous);
        this.memory?.release(previous.texture);
        fallbacks?.delete(alternate);
      }
      this.container.addChild(sprite);
      this.active.set(key, sprite);
      budget.installed = true;
    }
    while (this.inactive.size > this.unusedLimit) {
      const key = this.inactive.keys().next().value;
      this.invalidate([key]);
    }
    return this.active.size - (fallbacks?.size ?? 0);
  }
}
