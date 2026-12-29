import {TERRAIN_WIDTH as W, TERRAIN_HEIGHT as H, TERRAIN_SCALE, TERRAIN_TILE_SPAN, MAP_SCALE, Biome} from "../config.js";
import {tileToGeo} from "./britain.js";
import {townLinks} from "./historical-towns.js";
import {places, legacyPlaces} from "./geography.js";
import {PLACEMENT_CELL_SIZE, project, snapPlacementCenter, unproject, unprojectTerrain} from "./grid.js";

export const Road = Object.freeze({ STONE: 1, GRAVEL: 2, MUD: 3 });
export const ROAD_SURFACES = {
  [Road.STONE]: { label: "Stone", villagerSpeed: 1.5, speed: 5, bridge: "stone", widthCells: 1, deckCells: 1.625 },
  [Road.GRAVEL]: { label: "Gravel", villagerSpeed: 1.2, speed: 4, bridge: "wood", widthCells: 1, deckCells: 1.625 },
};
// Generated farm tracks still use MUD. Keep it out of the road tool's Object.entries list.
Object.defineProperty(ROAD_SURFACES, Road.MUD, {
  enumerable: false,
  value: { label: "Farm track", villagerSpeed: 1, speed: 3, bridge: "wood", widthCells: 1, deckCells: 1.625 },
});

const KM_PER_TILE = 111.2 / (83.9569 * MAP_SCALE);
const BRIDGE_COST = 52;

function roadPoint(u, v) {
  return project(snapPlacementCenter((u + .5) * TERRAIN_TILE_SPAN),
    snapPlacementCenter((v + .5) * TERRAIN_TILE_SPAN));
}

function bridgeCosts(terrain, waterways) {
  const edges = new Uint8Array(W * H), nodes = new Uint8Array(W * H);
  return (i, j, u, v, dx, dy) => {
    // The rendered ribbon can cross a dry-to-dry move or run beside the
    // source sample that owns it. Cache undirected edge tests across searches.
    if (!waterways || Math.min(terrain.streamDistance[i], terrain.streamDistance[j]) > 38) return 0;
    const from = Math.min(i, j);
    const offset = Math.abs(i - j);
    const bit = 1 << (offset === 1 ? 0 : offset === W - 1 ? 1 : offset === W ? 2 : 3);
    if (!(edges[from] & (bit << 4))) {
      const a = roadPoint(u, v), b = roadPoint(u + dx, v + dy);
      edges[from] |= bit << 4;
      if (waterways.crossesChannel(...a, ...b)) {
        edges[from] |= bit;
        if (!nodes[i]) nodes[i] = waterways.channelDistance(...a) < 1 ? 2 : 1;
        if (!nodes[j]) nodes[j] = waterways.channelDistance(...b) < 1 ? 2 : 1;
      }
    }
    if (!(edges[from] & bit)) return 0;
    return (nodes[i] === 2 ? 0 : BRIDGE_COST) + (nodes[j] === 2 ? 10 : 4);
  };
}

export function roadTravelHours(points, surface) {
  let tiles = 0;
  let [u, v] = unproject(...points[0]);
  for (let i = 1; i < points.length; i++) {
    const [nextU, nextV] = unproject(...points[i]);
    tiles += Math.hypot(nextU - u, nextV - v);
    [u, v] = [nextU, nextV];
  }
  return tiles * KM_PER_TILE / ROAD_SURFACES[surface].speed;
}
function route(terrain, from, to, cost, previous, bridgeCost, legacy, touched) {
  const goalU = to % W, goalV = Math.floor(to / W);
  // Reset just the cells visited by the previous search, not the full atlas.
  for (const i of touched) cost[i] = Infinity;
  touched.length = 0;
  previous[from] = -1;
  const heap = [];
  function push(id, score) {
    let i = heap.length;
    heap.push(null);
    while (i && heap[(i - 1) >> 1][1] > score) {
      heap[i] = heap[(i - 1) >> 1];
      i = (i - 1) >> 1;
    }
    heap[i] = [id, score];
  }
  function pop() {
    const first = heap[0], last = heap.pop();
    if (!heap.length) return first;
    let i = 0;
    while (i * 2 + 1 < heap.length) {
      let child = i * 2 + 1;
      if (child + 1 < heap.length && heap[child + 1][1] < heap[child][1]) child++;
      if (heap[child][1] >= last[1]) break;
      heap[i] = heap[child];
      i = child;
    }
    heap[i] = last;
    return first;
  }
  // Weighted octile distance directs the search towards the next town while
  // allowing detours for gradients, marshes and bridge costs. Legacy worlds
  // must reproduce their exact section order for saved road demolitions.
  const heuristic = legacy ? (u,v) => Math.hypot(u - goalU, v - goalV) : (u,v) => {
    const dx = Math.abs(u-goalU), dy = Math.abs(v-goalV);
    return 1.45 * (Math.max(dx,dy) + (Math.SQRT2-1)*Math.min(dx,dy));
  };
  touched.push(from);
  cost[from] = 0;
  push(from, 0);
  while (heap.length) {
    const [i, score] = pop();
    if (i === to) {
      const points = [];
      // Source raster centres can land on playable grid lines after scaling.
      for (let j = i; j !== -1; j = previous[j]) {
        points.push(roadPoint(j % W, Math.floor(j / W)));
      }
      return points.reverse();
    }
    const u = i % W, v = Math.floor(i / W);
    if (score > cost[i] + heuristic(u, v) + .001) continue;
    // Settle each node once in weighted searches. A closed node's negative
    // cost rejects stale queue entries and prevents repeated hill detours.
    const here = cost[i];
    if (!legacy) cost[i] = -1;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if ((!dx && !dy) || u + dx < 0 || u + dx >= W || v + dy < 0 || v + dy >= H) continue;
      const j = i + dx + dy * W;
      if (cost[j] < 0 || !terrain.land[j] || terrain.lake?.[j] || terrain.pond?.[j] || (dx && dy
        && (!terrain.land[i + dx] || !terrain.land[i + dy * W] || terrain.lake?.[i + dx] || terrain.lake?.[i + dy * W]))) continue;
      if (!legacy && (terrain.estuary[j] || (dx && dy && (terrain.estuary[i+dx] || terrain.estuary[i+dy*W]
        || terrain.pond?.[i+dx] || terrain.pond?.[i+dy*W])))) continue;
      const slope = Math.abs(terrain.elevation[i] - terrain.elevation[j]) * TERRAIN_SCALE;
      const biome = terrain.biome[j];
      const marsh = biome === Biome.MARSH || biome === Biome.FEN || biome === Biome.SALT_MARSH;
      const step = Math.hypot(dx, dy) * (1 + .035 * slope + .003 * slope ** 2
        + (marsh ? 2.3 : 0) + (terrain.channel[j] === 2 ? 7 + Math.log2(terrain.flow[j] / 112) * 2 : terrain.channel[j] ? 2.3 : 0)
        + (terrain.estuary[j] ? 8 : 0));
      const next = here + step + bridgeCost(i, j, u, v, dx, dy);
      if (next >= cost[j] - .0001) continue;
      if (cost[j] === Infinity) touched.push(j);
      cost[j] = next;
      previous[j] = i;
      push(j, next + heuristic(u + dx, v + dy));
    }
  }
  return null;
}
export function makeRoadNetwork(terrain, waterways, legacy = false) {
  const towns = (legacy ? legacyPlaces : places).filter(place => !place.region && !place.viewpoint);
  const cells = towns.map(({id,x,y}) => {
    const [u,v] = unprojectTerrain(x,y);
    let nearest = -1, best = Infinity;
    for(let dy=-4;dy<=4;dy++) for(let dx=-4;dx<=4;dx++) {
      const a=Math.floor(u)+dx,b=Math.floor(v)+dy,j=terrain.sampleIndex(a,b);
      const distance=Math.hypot(a+.5-u,b+.5-v)+(terrain.channel[j] ? 8 : 0);
      if (!legacy && (terrain.estuary[j] || terrain.channel[j] ||
        (waterways?.waterDistance?.(...roadPoint(a,b)) ?? Infinity) < 8)) continue;
      // The rock lies in a mixed shore pixel on the Clyde. Use its north
      // bank approach, never the detached spit opposite the fortress.
      if (!legacy && id === "dumbarton" && tileToGeo((a+.5)*TERRAIN_TILE_SPAN,(b+.5)*TERRAIN_TILE_SPAN)[1] < 55.937) continue;
      if(terrain.land[j] && !terrain.lake?.[j] && !terrain.pond?.[j] && distance<best) {nearest=j;best=distance;}
    }
    return nearest;
  });
  const touched = [], cost = new Float32Array(W * H).fill(Infinity);
  const previous = new Int32Array(W * H);
  const bridgeCost = bridgeCosts(terrain, waterways);
  const indices = new Map(towns.map((town,i) => [town.id,i]));
  const edges = legacy ? towns.flatMap((a,i)=>towns.slice(i+1).map((b,k)=>[i,i+k+1,Math.hypot(a.x-b.x,(a.y-b.y)*1.45)]))
    .sort((a,b)=>a[2]-b[2]) : townLinks.map(([a,b]) => [indices.get(a),indices.get(b)]);
  const components=towns.map((_,i)=>i), roads=[];
  for(const [a,b,distance] of edges) {
    const join=components[a]!==components[b];
    if ((legacy && !join && distance>5100 * MAP_SCALE) || cells[a]<0 || cells[b]<0) continue;
    const points=route(terrain,cells[a],cells[b],cost,previous,bridgeCost,legacy,touched);
    if (!points) continue;
    const cornerCut = PLACEMENT_CELL_SIZE * 2;
    const smooth=[points[0]];
    for(let i=1;i<points.length-1;i++) {
      const p=points[i], q=points[i-1], r=points[i+1];
      // A chamfer near the bank can cut across water that the route avoided.
      if (waterways && waterways.distance(...p) < 35) {
        smooth.push(p);
        continue;
      }
      smooth.push(p.map((value, axis) => value + (q[axis] - value) * cornerCut),
        p.map((value, axis) => value + (r[axis] - value) * cornerCut));
    }
    smooth.push(points.at(-1));
    const from = towns[a].id, to = towns[b].id;
    const surface = Road.GRAVEL;
    const pivots = points.slice(1,-1).filter((p,i) => {
      const a = points[i], b = points[i+2];
      return (p[0]-a[0])*(b[1]-p[1]) !== (p[1]-a[1])*(b[0]-p[0]);
    });
    roads.push({from, to, points: smooth, pivots, surface, hours: roadTravelHours(smooth, surface)});
    if(join) {const old=components[b];for(let i=0;i<components.length;i++) if(components[i]===old) components[i]=components[a];}
  }
  return roads;
}
