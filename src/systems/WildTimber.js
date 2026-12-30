// Local queries use the terrain's own vegetation sampler, even off camera.
// Only felled stems are persistent. Caches and reservations are per world.
export const TIMBER_RADIUS = 6; // world tiles, 48 placement cells

export class WildTimber {
  name = "Nearby woodland";
  removed = new Map();
  pending = new Set();
  claims = new Map();
  #stands = new WeakMap();

  nearby(site,revision) {
    const cached=this.#stands.get(site);
    if (cached && cached.revision===revision) return cached.trees;
    const u=(site.u0+site.u1)/2, v=(site.v0+site.v1)/2;
    const within=([a,b])=>(u-a)**2+(v-b)**2<=TIMBER_RADIUS**2;
    const trees=new Map();
    for (const tree of this.sample?.(u,v,TIMBER_RADIUS)??[]) {
      if (within(tree.at)) trees.set(tree.id,tree);
    }
    this.#stands.set(site,{revision,trees});
    return trees;
  }

  *available(site,revision) {
    const u=(site.u0+site.u1)/2, v=(site.v0+site.v1)/2;
    for (const id of this.pending) {
      const at=this.removed.get(id);
      if (!this.claims.has(id) && Math.hypot(u-at[0],v-at[1])<=TIMBER_RADIUS)
        yield {id,at,felled:true};
    }
    for (const [id,tree] of this.nearby(site,revision)) {
      if (!this.claims.has(id) && !this.removed.has(id)) yield tree;
    }
  }

  fell({id,at}) {
    this.removed.set(id,at);
    this.pending.add(id);
    this.invalidate?.(at);
  }

  restore(data) {
    for (const [id,at,pending] of data??[]) {
      this.removed.set(id,at);
      if (pending) this.pending.add(id);
      this.invalidate?.(at);
    }
  }

  save() {
    return Array.from(this.removed,([id,at])=>[id,at,this.pending.has(id)]);
  }
}
