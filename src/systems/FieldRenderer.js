import { ORCHARD } from "./Orchards.js";
import { updateOrchard } from "../render/orchard-art.js";
import { WOODLOT } from "./Forestry.js";
import { updateWoodlot } from "../render/woodlot.js";
import { TextureBudget, TextureCache } from "../render/texture-budget.js";
import { fieldCorners, fieldGrowthPercent } from "./FieldManager.js";
import { buildings } from "./BuildingManager.js";
import { GARDEN, gardenPhase, gardenTier } from "./Gardens.js";
import { fieldPoly } from "./field-shape.js";
import { makeFieldSurface, paintWork } from "../render/field-detail.js";
import { makeGardenArt } from "../render/garden-art.js";
import { harvestCount, harvestSurface } from "../render/harvest-art.js";
import { makeHedgePieces, pastureGates, pastureRoadRevision, isPasture } from "../render/pasture-art.js";
import { grassLimit, feedingSpot } from "./Livestock.js";
import { herdKey, herdSprites, haySurface } from "../render/livestock-art.js";
import { hedgeCuts, hedgeDepth, walkerHedgeDepth } from "./hedge-depth.js";
import { project, terrainDetailTier } from "../world/grid.js";

const SOIL_COLORS = {Plowed:0x644638,Sown:0x8b9d54,Growing:0x466941,Ripe:0xbc964a,Stubble:0xb4a078};
const CLOSE_SOIL = {Plowed:0x5c4033,Sown:0x64583a,Growing:0x505638,Ripe:0x887044,Stubble:0x9c835d};

function blend(from, to, alpha) {
  let color = 0;
  for (const shift of [16,8,0]) {
    const start = (from >> shift) & 255, end = (to >> shift) & 255;
    color |= Math.round(start + (end-start)*alpha) << shift;
  }
  return color;
}
function spriteOf(pixi, surface, x=0, y=0) {
  const sprite = new pixi.Sprite(pixi.Texture.from(surface.canvas,true));
  sprite.position.set(surface.left+x,surface.top+y);
  sprite.width = surface.width;
  sprite.height = surface.height;
  return sprite;
}

// Map a plot (and anything else) into its own bounding-box coordinates.
function localise(shape, u0, v0) {
  return {...shape, u0:shape.u0-u0, v0:shape.v0-v0, u1:shape.u1-u0, v1:shape.v1-v0,
    ...(shape.poly ? {poly:shape.poly.map(([u,v])=>[u-u0,v-v0])} : {})};
}

// Where each side of a field's hedge must be split so that no piece straddles
// a nearby building (one piece cannot be both behind and in front of it).
function edgeCuts(field, nearby) {
  const poly=fieldPoly(field);
  return poly.map((a,i)=>hedgeCuts(a,poly[(i+1)%poly.length],nearby));
}

// The hedge and gates around a field or pasture, as short pieces in map
// coordinates. Each piece is its own sprite so it can be depth-sorted with
// the buildings: a single ring sprite in the field layer was always drawn
// underneath every building, even ones standing behind the hedge.
function hedgePieces(pixi, field, frost, lod, gates, cuts=[]) {
  const {u0,v0,u1,v1,pastureType:type,poly}=field;
  const local={u0:0,v0:0,u1:u1-u0,v1:v1-v0,type,...(poly ? {poly:poly.map(([u,v])=>[u-u0,v-v0])} : {})};
  const [x,y]=project(u0,v0);
  return makeHedgePieces(local,frost,lod,gates,i=>cuts[i] ?? []).map(({surface,a,b}) => ({
    sprite:spriteOf(pixi,surface,x,y),
    a:[a[0]+u0,a[1]+v0], b:[b[0]+u0,b[1]+v0],
    start:project(a[0]+u0,a[1]+v0), end:project(b[0]+u0,b[1]+v0),
  }));
}

// Reuse the animal textures and move only the feet and depth anchors.
function herdPieces(pixi, field, tick, lod, frost, cache) {
  const acquire=(key,paint)=>cache.acquire(key,()=>{
    const surface=paint();return {surface,texture:pixi.Texture.from(surface.canvas,true)};
  });
  return herdSprites(field,tick,lod,frost,acquire).map(({assets,at,move})=>{
    const {surface,texture}=assets[0],sprite=new pixi.Sprite(texture);
    sprite.anchor.set(-surface.left/surface.width,-surface.top/surface.height);
    sprite.width=surface.width;sprite.height=surface.height;
    return {sprite,a:at,b:at,frames:assets.map(asset=>asset.texture),move,shared:true};
  });
}

function updatePasture(pixi,view,field,lod,frost,tick,reduced) {
  // Advance on simulation time, independently of crop and hedge textures.
  const time = Math.floor(tick*40)/40;
  const size = Math.min(3,Math.ceil((field.hay ?? 0)/24));
  const wear = Math.round(10*(1-field.grass/grassLimit(field)))/10;
  if (view.time===time && size===view.stackSize && view.wear.alpha===wear && reduced===view.reduced) return false;
  view.time=time;
  view.reduced=reduced;
  let changed = view.wear.alpha!==wear || view.stackSize!==size;
  view.wear.alpha=wear;
  if (size && !view.stack) {
    const at=feedingSpot(field), surface=haySurface(field,frost,lod);
    const sprite=spriteOf(pixi,surface);
    sprite.anchor.set(-surface.left/surface.width,-surface.top/surface.height);
    sprite.position.set(...project(...at));
    view.stack=sprite;
    view.pieces.push({sprite,a:at,b:at});
  }
  if (view.stack && size!==view.stackSize) {
    view.stack.visible=!!size;
    view.stack.width=6+size*2;
    view.stack.height=view.stack.width;
  }
  view.stackSize=size;
  for (const {sprite,move,frames,a} of view.pieces) {
    if (!move) continue;
    const {frame,facing}=move(time,reduced || lod===2);
    const [x,y]=project(...a);
    if (sprite.x===x && sprite.y===y && sprite.texture===frames[frame] && Math.sign(sprite.scale.x)===facing) continue;
    sprite.texture=frames[frame];
    sprite.scale.x=Math.abs(sprite.scale.x)*facing;
    sprite.position.set(x,y);
    changed=true;
  }
  return changed;
}

// A house garden: flat beds in the field layer, with the wooden fence and
// the taller features (fruit tree, skeps, coop, sty…) as depth-sorted pieces.
function gardenView(pixi, field, lod, frost, phase, gates) {
  const {u0,v0} = field;
  const [x,y] = project(u0,v0);
  const art = makeGardenArt(localise(field,u0,v0), localise(field.house,u0,v0),
    {frozen:frost, lod, phase, gates, seed:field.id*7919+(field.house?.id ?? 0)});
  const view = spriteOf(pixi,art.ground,x,y);
  view.pieces = art.pieces.map(({surface,a,b}) => ({
    sprite:spriteOf(pixi,surface,x,y),
    a:[a[0]+u0,a[1]+v0], b:[b[0]+u0,b[1]+v0],
  }));
  view.cropBounds = fieldCorners(field);
  return view;
}

function buildView(pixi, field, lod, frost, autumn, season, terrain, waterways, growth, wind, gates, pasture, tick, herdCache, cuts) {
  let view;
  function surfaceFor(stage) {
    const plot = {...field,stage};
    let base = (lod === 0 ? CLOSE_SOIL : SOIL_COLORS)[stage];
    if (autumn && stage !== "Growing" && stage !== "Sown") base = blend(base,0xb19b72,.24);
    if (frost && lod === 0) base = blend(base,0xe5edf1,.18);
    const highlight = stage === "Ripe" && field.crop === "flax" ? 0x969ec1 : blend(base,0xd7ba7a,.64);
    const soil = [base,highlight,blend(base,0x2e271b,.50)].map(color => "#"+color.toString(16).padStart(6,"0"));
    return makeFieldSurface(plot,frost,soil,terrain,waterways,season,lod,
      stage === "Ripe" ? 1 : growth,wind && !field.pass);
  }
  if (pasture || field.pastureType===ORCHARD || field.stage === "Unplowed") {
    view = new pixi.Container();
  } else if (field.pass) {
    const after = surfaceFor(field.pass.to);
    let before;
    if (field.pass.from === "Unplowed") {
      const canvas = after.canvas.cloneNode();
      before = {...after,canvas};
    } else before = surfaceFor(field.pass.from);
    view = spriteOf(pixi,before);
    view.paintWork = paintWork(field,before,after);
  } else {
    const surface = surfaceFor(field.stage);
    view = spriteOf(pixi,surface);
    view.crops = surface.crops;
  }
  view.pieces = field.pastureType===WOODLOT ? [] : hedgePieces(pixi,field,frost,lod,gates,cuts);
  if (pasture) {
    view.wear = view.addChild(new pixi.Graphics());
    view.wear.poly(fieldCorners(field).flat()).fill({color:0x927448,alpha:frost ? .13 : .42});
    view.pieces.push(...herdPieces(pixi,field,tick,lod,frost,herdCache));
  }
  view.cropBounds = fieldCorners(field);
  return view;
}

// Give the sheaves their own texture and depth. Collecting a load only
// changes this small sprite, leaving the stubble and hedges intact.
function updateHarvest(pixi,view,field,lod) {
  const count = harvestCount(field.produce,lod);
  if ((view.harvestCount ?? 0) === count) return false;
  if (view.harvestCount) {
    const {sprite} = view.pieces.pop();
    sprite.destroy({texture:true,textureSource:true});
  }
  view.harvestCount = count;
  if (count) {
    const sprite = spriteOf(pixi,harvestSurface(field,count,lod),...project(...field.pile));
    view.pieces.push({sprite,a:field.pile,b:field.pile});
  }
  return true;
}

function detach(view) {
  view.parent?.removeChild(view);
  for (const {sprite} of view.pieces) sprite.parent?.removeChild(sprite);
}
function release(view,memory) {
  detach(view);
  for (const {sprite,frames,shared} of view.pieces) {
    if(shared){
      for(const texture of frames)memory.release(texture);
      sprite.destroy();
    }else{
      sprite.destroy({texture:true,textureSource:true});
    }
  }
  view.wear?.destroy();
  view.destroy({texture:true,textureSource:true});
}

export function createFieldRenderer(pixi, world, manager, terrain, waterways, memory=new TextureBudget()) {
  const herdCache=new TextureCache(memory,512);
  const layer = world.addChild(new pixi.Container({sortableChildren:true}));
  const plots = new Map(), gatePlans = new WeakMap(), wanted = new Set();
  // Index the visible boundary pieces by screen column for nearby walkers.
  const columns = new Map();
  function indexHedge(piece) {
    const x=piece.start[0], end=piece.end[0];
    for(let i=Math.floor((Math.min(x,end)-1)/16);i<=Math.floor((Math.max(x,end)+1)/16);i++) {
      if(!columns.has(i)) columns.set(i,[]);
      columns.get(i).push(piece);
    }
  }
  let lod = 2;
  function gatePlan(field) {
    let plan=gatePlans.get(field);
    const revision=manager.path?.revision ?? 0;
    if (plan?.revision!==revision || plan.roads!==pastureRoadRevision) {
      const gates=field.pastureType===GARDEN ? pastureGates(field) : (manager.path?.gatesFor ?? pastureGates)(field);
      plan={revision,roads:pastureRoadRevision,gates,key:gates.map(({edge,t})=>`${edge}:${t}`).join(',')};
      // The path revision changes when buildings or plot boundaries move.
      // A hedge cut and its relative depth are independent of crop growth.
      // Allow for projecting roofs, tall towers and the hedge itself.
      const west = project(field.u0,field.v1)[0]-24, east = project(field.u1,field.v0)[0]+24;
      const north = project(field.u0,field.v0)[1]-80, south = project(field.u1,field.v1)[1]+80;
      plan.nearby = buildings.filter(b => project(b.u1,b.v0)[0]>=west && project(b.u0,b.v1)[0]<=east
        && project(b.u1,b.v1)[1]>=north && project(b.u0,b.v0)[1]<=south);
      if (field.pastureType !== GARDEN) {
        plan.cuts = edgeCuts(field,plan.nearby);
        plan.cutKey = plan.cuts.map(edge=>edge.map(t=>t.toFixed(4)).join(",")).join(";");
      }
      gatePlans.set(field,plan);
    }
    return plan;
  }

  manager.addEventListener("footprintchange",({detail: field}) => {
    gatePlans.delete(field);
    const entry = plots.get(field.id);
    if (!entry) return;
    for (const {view} of entry.views.values()) release(view,memory);
    plots.delete(field.id);
  });

  return {
    walkerDepth(x,y,base) {
      const pieces=columns.get(Math.floor(x/16));
      return pieces ? walkerHedgeDepth(x,y,base,pieces) : base;
    },
    get lod() { return lod; },
    motionPlants() { return []; },
    motionCropFields() { return layer.children.filter(view => view.crops?.length); },
    update(camera, recipe, _chunkLod, opacity) {
      lod = 2 - terrainDetailTier(camera.zoom, 2 - lod);
      columns.clear();
      layer.alpha = opacity;
      // The building layer (depth-sorted); hedges join it so they sort with buildings.
      const depthLayer = world.children[world.getChildIndex(layer)+1]?.children[1] ?? layer;
      const [left,top,right,bottom] = camera.bounds();
      const frost = recipe.some(({style,alpha})=>style==="winter" && alpha>=.30);
      const autumn = recipe.some(({style,alpha})=>style==="autumn" && alpha>=.30);
      const season = frost ? "winter" : recipe.findLast(({alpha})=>alpha>.55)?.style;
      wanted.clear();
      let changed = false;
      for (const field of opacity > 0 ? manager.fields : []) {
        const [west] = project(field.u0,field.v1);
        const [east] = project(field.u1,field.v0);
        const [,north] = project(field.u0,field.v0);
        const [,south] = project(field.u1,field.v1);
        if (east+19<left || west-14>right || south+7<top || north-25>bottom) continue;
        wanted.add(field.id);
        const orchard = field.pastureType===ORCHARD;
        const garden = field.pastureType === GARDEN, forest = field.pastureType === WOODLOT;
        const pasture=isPasture(field.pastureType), plan=forest ? {gates:[]} : gatePlan(field);
        const phase = garden ? gardenPhase(manager.tick) : null;
        const growth = !orchard && !forest && !pasture && !garden && !field.pass && lod === 0 ? Math.floor(fieldGrowthPercent(field,manager.tick)/10)/10 : 0;
        const wind = !orchard && !forest && !pasture && !garden && lod === 0 && camera.zoom >= 3 && !camera.reducedMotion;
        // Hedges are re-cut when a building is placed or removed beside them.
        const {cuts,cutKey} = plan;
        // A pasture is redrawn when an animal is born or grows a stage.
        const key = (garden ? [GARDEN,gardenTier(field.house),phase,frost,plan.key]
          : orchard ? [ORCHARD,field.crop,frost,plan.key,cutKey,buildings.length]
          : forest ? [WOODLOT,season,buildings.length]
          : pasture ? [field.pastureType,frost,plan.key,cutKey,herdKey(field,manager.tick,lod)]
          : [field.crop,field.stage,frost,autumn,lod === 0 ? season : null,growth,wind,plan.key,cutKey]).join("/");
        const entry = plots.get(field.id) ?? {views:new Map(), shown:null};
        plots.delete(field.id);
        plots.set(field.id,entry);
        let cached = entry.views.get(lod);
        if (cached?.key !== key || cached.pass !== field.pass) {
          if (cached) {
            if (entry.shown === cached.view) entry.shown = null;
            release(cached.view,memory);
          }
          const view = garden ? gardenView(pixi,field,lod,frost,phase,plan.gates)
            : buildView(pixi,field,lod,frost,autumn,season,terrain,waterways,growth,wind,plan.gates,pasture,manager.tick,herdCache,cuts);
          cached = {key,pass:field.pass,view};
          entry.views.set(lod,cached);
        }
        if (orchard && updateOrchard(pixi,cached.view,field,manager.tick,frost,lod,herdCache,memory,buildings)) changed=true;
        if (forest && updateWoodlot(pixi,cached.view,field,manager.tick,season,lod,herdCache,memory,buildings)) changed=true;
        if (pasture && updatePasture(pixi,cached.view,field,lod,frost,manager.tick,camera.reducedMotion)) changed = true;
        if (!orchard && !forest && !pasture && !garden && updateHarvest(pixi,cached.view,field,lod)) changed = true;
        if (cached.view.paintWork?.()) {
          cached.view.texture.source.update();
          changed = true;
        }
        if (entry.shown !== cached.view) {
          if (entry.shown) detach(entry.shown);
          if(pasture||forest||orchard)for(const [otherLOD,other] of entry.views){
            if(otherLOD!==lod){release(other.view,memory);entry.views.delete(otherLOD);}
          }
          layer.addChild(cached.view);
          entry.shown = cached.view;
          changed = true;
        }
        const alpha = depthLayer === layer ? 1 : opacity;
        for (const piece of cached.view.pieces) {
          const {sprite,a,b}=piece;
          if (piece.start) indexHedge(piece);
          if (sprite.parent !== depthLayer) {depthLayer.addChild(sprite);changed = true;}
          if (piece.depth == null && (piece.move || piece.depthPlan !== plan)) {
            piece.hedgeDepth = hedgeDepth(a,b,plan.nearby);
            piece.depthPlan = plan;
          }
          const depth = piece.depth ?? piece.hedgeDepth;
          if (sprite.zIndex !== depth || sprite.alpha !== alpha) changed = true;
          sprite.zIndex = depth;
          sprite.alpha = alpha;
        }
      }
      for (const [id,entry] of plots) {
        if (wanted.has(id)) continue;
        if (entry.shown) {
          detach(entry.shown);
          entry.shown = null;
          changed = true;
        }
        // Non-visible animal art is reusable via the shared texture cache;
        // drop its active refs immediately rather than pinning nearby herds.
        const hasHerd=[...entry.views.values()].some(({view})=>view.pieces.some(piece=>piece.shared));
        if (!hasHerd && plots.size <= wanted.size+12) continue;
        for (const {view} of entry.views.values()) release(view,memory);
        plots.delete(id);
      }
      herdCache.trim();memory.trim();
      return changed;
    },
  };
}
