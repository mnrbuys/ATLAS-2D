const MiB = 1024 * 1024;

export function textureProfile(device = globalThis.navigator) {
  const memory = device?.deviceMemory;
  const compact = memory ? memory <= 4 : device?.hardwareConcurrency <= 4;
  return compact
    ? {limit: 96 * MiB, scale: .75, dpr: 1.5}
    : {limit: 192 * MiB, scale: 1, dpr: 2};
}

// One RGBA copy per owned texture. The idle set is ordered by last release.
// Trim after a draw so a texture can move between users without a repaint.
export class TextureBudget {
  constructor(profile = textureProfile()) {
    this.profile = profile;
    this.entries = new Map();
    this.idle = new Set();
    this.bytes = this.peak = this.evictions = 0;
  }

  track(texture, dispose = () => texture.destroy(true)) {
    const {pixelWidth, pixelHeight} = texture.source;
    const bytes = pixelWidth * pixelHeight * 4;
    this.entries.set(texture, {bytes, dispose, users: 1});
    this.bytes += bytes;
    this.peak = Math.max(this.peak, this.bytes);
    return texture;
  }

  retain(texture) {
    const entry = this.entries.get(texture);
    if (entry.users++ === 0) this.idle.delete(texture);
    return texture;
  }

  release(texture) {
    const entry = this.entries.get(texture);
    if (--entry.users === 0) this.idle.add(texture);
  }

  evict(texture) {
    if (!this.idle.delete(texture)) return false;
    const entry = this.entries.get(texture);
    this.entries.delete(texture);
    this.bytes -= entry.bytes;
    this.evictions++;
    entry.dispose();
    return true;
  }

  trim() {
    for (const texture of this.idle) {
      if (this.bytes <= this.profile.limit) break;
      this.evict(texture);
    }
  }

  stats() {
    return {textureMiB: this.bytes / MiB, textureLimitMiB: this.profile.limit / MiB,
      peakTextureMiB: this.peak / MiB, textureEvictions: this.evictions,
      idleTextures: this.idle.size, textureCount: this.entries.size};
  }
}

// Reuse detached objects only. Drop backing stores and references to plants,
// grass and destroyed textures before retaining a small number of shells.
export class ChunkPool {
  sprites = [];
  canvases = [];

  recycle(sprite, canvas, empty) {
    const texture = sprite.texture;
    sprite.texture = empty;
    sprite.plants = sprite.grass = undefined;
    texture.destroy(true);
    canvas.width = canvas.height = 0;
    if (this.sprites.length < 4) {
      this.sprites.push(sprite);
      this.canvases.push(canvas);
    } else sprite.destroy();
  }
}

// Each caller owns one reference. Keys are local to the painter, while the
// eviction order is shared with all other caches in the renderer.
export class TextureCache {
  constructor(memory, limit = Infinity) {
    this.memory = memory;
    this.limit = limit;
    this.items = new Map();
  }

  acquire(key, create) {
    let item = this.items.get(key);
    if (item) {
      this.memory.retain(item.texture);
      this.items.delete(key);
    } else {
      item = create();
      this.memory.track(item.texture, () => {
        this.items.delete(key);
        item.texture.destroy(true);
      });
    }
    this.items.set(key, item);
    return item;
  }

  trim() {
    for (const item of this.items.values()) {
      if (this.items.size <= this.limit) break;
      this.memory.evict(item.texture);
    }
  }
}
