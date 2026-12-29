import { clamp, hash, mix } from "../math.js";
import { groundKind } from "./ground-variation.js";

// Interpolate the same four material samples used for the painted base.
// Reuse the caller's scratch object; uniform terrain needs no interpolation.
const EMPTY = Object.freeze({broad:0, medium:0, soil:0, litter:0});
export function blendedGroundKind(biomes, width, u, v, out) {
  const x = Math.floor(u), y = Math.floor(v), a = u-x, b = v-y;
  const i = y*width+x, j = i+width;
  const p = biomes[i], q = biomes[i+1], r = biomes[j], s = biomes[j+1];
  if (p === q && p === r && p === s) return groundKind(p);
  const k0 = groundKind(p) ?? EMPTY, k1 = groundKind(q) ?? EMPTY;
  const k2 = groundKind(r) ?? EMPTY, k3 = groundKind(s) ?? EMPTY;
  out.broad = mix(mix(k0.broad,k1.broad,a),mix(k2.broad,k3.broad,a),b);
  out.medium = mix(mix(k0.medium,k1.medium,a),mix(k2.medium,k3.medium,a),b);
  out.soil = mix(mix(k0.soil,k1.soil,a),mix(k2.soil,k3.soil,a),b);
  out.litter = mix(mix(k0.litter,k1.litter,a),mix(k2.litter,k3.litter,a),b);
  return out;
}

// Complement regional hillshade with a restrained local surface normal.
// No terrain elevations or buildability are changed. The shore painter
// remains authoritative; missing or wet neighbouring samples add no relief.
export function localLandShade(terrain, index, u, v) {
  const shade = terrain.hillshade[index];
  if (!terrain.land[index] || terrain.lake[index] || terrain.estuary[index]) return shade;
  const left = terrain.sampleIndex(u-1,v), right = terrain.sampleIndex(u+1,v);
  const up = terrain.sampleIndex(u,v-1), down = terrain.sampleIndex(u,v+1);
  const height = terrain.elevation[index];
  const dryHeight = i => terrain.land[i] && !terrain.lake[i] && !terrain.estuary[i] ? terrain.elevation[i] : height;
  const du = dryHeight(right)-dryHeight(left), dv = dryHeight(down)-dryHeight(up);
  const coast = clamp(terrain.coast[index]/60,0,1);
  const local = (du*.83+dv*.41)/(24+height*.035+Math.hypot(du,dv));
  return clamp(shade + local*.15*coast,-.76,.70);
}

// Fine, directional ground texture on the highest terrain tier. The detail
// has a fixed world-space wavelength (not the chunk's raster resolution).
export function materialDetail(kind,winter,warp,grain) {
  if (!kind) return 0;
  const strength = 4 + kind.soil*5 + kind.litter*3 + (1-kind.broad)*4;
  return (warp*strength + grain*7)*(winter ? .28 : 1);
}

// Field colour is tied to its ID and location, not stage, zoom or frame.
export function fieldTone(field) {
  const seed = hash(Math.floor(field.u0*8),Math.floor(field.v0*8),field.id ?? 0);
  return (seed-.5)*.14;
}

export function fieldRowStyle(seed,row) {
  const n = hash(row,seed,761);
  return {width:.8+n*.4, alpha:.68+hash(row,seed,762)*.32,
    bend:(hash(row,seed,763)-.5)*1.15};
}

// Grass stamps pick from a bilinear distribution of neighbouring biome
// centres. A deterministic probability per stamp blends colours and species
// over the painted ecotone without painting four overlapping brushes.
export function groundCoverBiome(terrain,u,v,randomU,randomV) {
  const x=u-.5, y=v-.5;
  const left=Math.floor(x), top=Math.floor(y);
  return terrain.biomeAt(left+(randomU<x-left?1:0),top+(randomV<y-top?1:0));
}
