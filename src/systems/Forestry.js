import { Biome } from "../config.js";
import { PLACEMENT_CELL_SIZE as CELL, unproject } from "../world/grid.js";
import { hash } from "../math.js";
import { fieldCells, fieldContains } from "./field-shape.js";
import { travel } from "./Footpaths.js";
import { workRate } from "./Villagers.js";
import { stockTotal } from "./ResourceEconomy.js";

export const WOODLOT = "woodlot";
export const MAX_WOODLOT_CELLS = 150;

// Game days to maturity. Use the native ground at each planting site,
// including on plots that span more than one biome.
const sites = new Map([
  [Biome.HAY_MEADOW, ["ash",90]],
  [Biome.GRASSLAND, ["oak",120]],
  [Biome.CHALK_DOWNS, ["beech",150]],
  [Biome.GORSE_HEATH, ["birch",180]],
  [Biome.HEATHER_MOOR, ["pine",210]],
  [Biome.MONTANE_GRASS, ["pine",240]],
]);
export const plantingSite = (terrain,u,v) => sites.get(terrain.biomeAt(Math.floor(u),Math.floor(v)));

// Scatter stems in a stable, shuffled order. Keep small stands and openings
// instead of reserving one stem per square. The same plan drives the preview.
export function plantingPlan(shape,terrain,previous=null) {
  const cells=fieldCells(shape);
  const target=previous?.length ?? Math.max(1,Math.round(cells.length/6));
  const options=cells.map(([u,v])=>{
    const i=u/CELL,j=v/CELL;
    let at=[u+CELL*(.08+.84*hash(i,j,307)),v+CELL*(.08+.84*hash(i,j,308))];
    if (!fieldContains(shape,...at)) at=[u+CELL*.513,v+CELL*.5037];
    const [species,days]=plantingSite(terrain,u,v);
    return {at,species,days,rank:hash(i,j,306)};
  }).sort((a,b)=>a.rank-b.rank);
  const trees=[];
  // Older saves retain every tree, its biome, age and any undelivered load.
  const old=previous?.slice();
  for(const spacing of [1.65,1.25,0]) {
    for(const spot of options) {
      if (trees.length===target) return trees;
      if (spot.used || trees.some(t=>Math.hypot(t.at[0]-spot.at[0],t.at[1]-spot.at[1])<CELL*spacing)) continue;
      const {at,species,days}=spot;
      const k=old?.findIndex(t=>t.days===days && t.species===species);
      if (k===-1) continue;
      trees.push(old ? {...old.splice(k,1)[0],at} : {at,species,days,planted:null});
      spot.used=true;
    }
  }
  return trees.concat(old??[]);
}

// A felled tree remains a load on the plot until handover at the camp.
// Claims and routes are transient, so interrupted jobs can be reclaimed.
export function treeStage(tree,tick) {
  if (tree.felled) return -1;
  if (tree.planted===null) return 0;
  return Math.min(5,1+Math.floor(4*Math.max(0,tick-tree.planted)/tree.days));
}
export function woodlotSummary(field,tick) {
  let vacant=0,mature=0,felled=0,next=Infinity;
  for (const tree of field.trees) {
    const stage=treeStage(tree,tick);
    if (!stage) vacant++;
    else if (stage===5) mature++;
    else if (stage===-1) felled++;
    else next=Math.min(next,Math.ceil(tree.planted+tree.days-tick));
  }
  return {vacant,mature,felled,next,growing:field.trees.length-vacant-mature-felled};
}

const claims=new WeakMap();
const retries=new WeakMap();
export function cancelForestry(field) {
  for (const tree of field.trees) claims.get(tree)?.cancel();
}

function assign(worker,site,plots,path,tick,wild) {
  const planting=site.type==="forester";
  const from=worker.walkPosition ?? site;
  const origin=planting ? from : site;
  const [x,y]=Array.isArray(origin)?origin:[(origin.u0+origin.u1)/2,(origin.v0+origin.v1)/2];
  const candidates=[];
  for (const field of plots) for (const tree of field.trees) {
    const stage=treeStage(tree,tick);
    if (claims.has(tree) || (planting ? stage!==0 : stage!==5 && !tree.felled)) continue;
    candidates.push({tree,field,distance:(tree.at[0]-x)**2+(tree.at[1]-y)**2});
  }
  if (!planting && !site.plotsOnly && wild) {
    for (const tree of wild.available(site,path.revision))
      candidates.push({tree,field:wild,distance:(tree.at[0]-x)**2+(tree.at[1]-y)**2});
  }
  candidates.sort((a,b)=>Number(!!b.tree.felled)-Number(!!a.tree.felled)||a.distance-b.distance);
  // A blocked gate can make a whole plantation unreachable. Limit costly
  // searches and rotate through the remaining candidates on later days.
  if (!candidates.length) {
    retries.set(worker,{offset:0,day:Math.floor(tick)+1});
    return;
  }
  const offset=retries.get(worker)?.offset??0;
  const attempts=Math.min(2,candidates.length);
  for (let i=0;i<attempts;i++) {
    const {tree,field}=candidates[(offset+i)%candidates.length];
    const approach=path(from,tree.at);
    if (!approach.length || (!planting && !path(tree.at,site).length)) continue;
    const registry=field===wild ? wild.claims : claims;
    const key=field===wild ? tree.id : tree;
    const task={forestry:true,wild:field===wild,field,tree,site,from,target:tree.at,travel:0,path:approach,
      revision:path.revision,position:approach[0],remaining:planting?1:tree.felled?0:2,
      cancel(){
        registry.delete(key);
        worker.walkPosition=unproject(...this.position);
        if(worker.farmTask===this)worker.farmTask=null;
      }};
    retries.delete(worker);
    registry.set(key,task);
    worker.farmTask=task;
    return task;
  }
  retries.set(worker,{offset:(offset+attempts)%candidates.length,day:Math.floor(tick)+1});
}

function work(task,path,start,end,rate,logs) {
  const {site,tree}=task;
  if (task.revision!==path.revision) {
    const route=path.repair(task.path,task.travel,task.from,task.target);
    if (!route?.length) return task.cancel();
    task.path=route;
    task.revision=path.revision;
  }
  let time=start;
  for (;;) {
    time+=travel(task,end-time,path.speedAt);
    if (task.travel<task.path.length-1) return;
    if (task.load) {
      const stock=site.inventory.output;
      stock.Logs=(stock.Logs??0)+task.load;
      if (task.wild) task.field.pending.delete(tree.id);
      else {
        tree.planted=null;
        delete tree.felled;
      }
      task.cancel();
      return;
    }
    const planting=site.type==="forester";
    task.action=planting?"Planting":"Felling";
    const spent=Math.min(Math.max(0,end-time),task.remaining/rate);
    task.remaining-=spent*rate;
    time+=spent;
    if (task.remaining>1e-8) return;
    if (planting) {
      tree.planted=time;
      task.cancel();
      return;
    }
    if (task.wild) {
      if (!tree.felled) task.field.fell(tree);
    } else tree.felled=true;
    const route=path(tree.at,site);
    if (!route.length) return task.cancel();
    Object.assign(task,{from:tree.at,target:site,travel:0,path:route,position:route[0],
      action:"Carrying logs",item:"Logs",load:logs});
  }
}

// Share workers across all local plots. Reserve space for each pending
// load before sending another cutter, including at the village stock cap.
export function workForestry(village,plots,path,start,end,defs,room,wild) {
  const logs=defs["logging-camp"].recipe.outputs.Logs;
  let allowance=room?.get("Logs")??Infinity;
  for (const site of village.sites) {
    if (site.type!=="forester" && site.type!=="logging-camp" || site.npcTown || site.construction) continue;
    const logging=site.type==="logging-camp";
    const workers=village.workers(site);
    let free=defs[site.type].capacity-stockTotal(site.inventory.output);
    let busy=false;
    for (const worker of workers) {
      let task=worker.farmTask;
      if (worker.buildTask || (task && !task.forestry)) continue;
      if (task) {
        // Changing the source stops an uncut job, but finishes an existing load.
        const unavailable=task.wild ? !task.load && !task.tree.felled &&
          (site.plotsOnly || !wild.nearby(site,path?.revision).has(task.tree.id))
          : !plots.includes(task.field);
        if (task.site!==site || unavailable) {task.cancel();task=null;}
      }
      if (site.productionPaused || !path || (logging && Math.min(free,allowance)<logs)) {
        task?.cancel();
        continue;
      }
      if (!task) {
        if (retries.get(worker)?.day>start) continue;
        task=assign(worker,site,plots,path,start,wild);
        if (!task) continue;
      }
      if (logging) {free-=logs;allowance-=logs;}
      busy=true;
      work(task,path,start,end,workRate(worker),logs);
    }
    if (busy) site.activeDays+=end-start;
    site.forestStatus=!plots.length && (!logging || site.plotsOnly) && !busy?"Designate a forestry plot in this settlement."
      : !workers.length?"Assign workers."
      : busy ? (logging?"Felling trees and hauling logs":"Planting saplings")
      : logging && Math.min(free,allowance)<logs?"Waiting for log storage or a higher stock target."
      : !path?"Waiting for paths."
      : logging?"Waiting for reachable mature trees.":"Waiting for open planting sites or a clear path.";
  }
}
