import { DAYS_PER_MONTH, MONTHS_PER_YEAR } from "./Calendar.js";
import { fieldCells, fieldPoly, edgeDistance } from "./field-shape.js";
import { PLACEMENT_CELL_SIZE as CELL } from "../world/grid.js";

export const ORCHARD = "orchard";
export const FRUIT = Object.freeze({
  apple:  {name:"Apple",  product:"Apples",   years:3, month:9,  yield:4},
  pear:   {name:"Pear",   product:"Pears",    years:4, month:10, yield:5},
  plum:   {name:"Plum",   product:"Plums",    years:2, month:8,  yield:3},
  cherry: {name:"Cherry", product:"Cherries", years:2, month:6,  yield:2},
});
export const FRUIT_GOODS = Object.values(FRUIT).map(kind=>kind.product);
const YEAR = MONTHS_PER_YEAR*DAYS_PER_MONTH;
const WINDOW = 2*DAYS_PER_MONTH;

// Choose the offset that fits the most trees clear of the hedge. Keeping
// whole rows on the placement grid lets farmers approach each trunk.
export function orchardPlan(shape) {
  const poly=fieldPoly(shape), rows=Array.from({length:9},()=>[]);
  const narrow=Math.min(shape.u1-shape.u0,shape.v1-shape.v0)<=2*CELL;
  let best, clearance=-1;
  for(const [u,v] of fieldCells(shape)){
    const at=[u+CELL/2,v+CELL/2], distance=edgeDistance(poly,...at);
    if(distance>clearance){ best=at; clearance=distance; }
    if(distance<CELL*(narrow ? .45 : .95))continue;
    const i=Math.round((u-shape.u0)/CELL), j=Math.round((v-shape.v0)/CELL);
    rows[i%3+3*(j%3)].push({at});
  }
  const trees=rows.reduce((a,b)=>a.length>=b.length?a:b);
  if(!trees.length)return best ? [{at:best}] : [];
  return trees;
}

export function matureAt(tree,kind) {
  return tree.planted==null ? Infinity : tree.planted+kind.years*YEAR;
}

// A tree has to be mature at the opening of the harvest. Missed fruit
// falls after two months. Picked fruit stays on the plot until delivered.
export function harvestAt(tree,kind,tick) {
  const offset=(kind.month-1)*DAYS_PER_MONTH;
  const earliest=Math.max(matureAt(tree,kind),(tree.picked ?? -Infinity)+YEAR);
  const first=Math.ceil((earliest-offset)/YEAR)*YEAR+offset;
  const season=Math.floor((tick-offset)/YEAR)*YEAR+offset;
  return Math.max(first,season+(tick>=season+WINDOW ? YEAR : 0));
}

export function orchardSummary(field,tick) {
  const kind=FRUIT[field.crop];
  let planted=0,mature=0,ripe=0,next=Infinity;
  if(kind)for(const tree of field.trees){
    if(tree.planted==null)continue;
    planted++;
    if(tick>=matureAt(tree,kind))mature++;
    const date=harvestAt(tree,kind,tick);
    if(date<=tick)ripe++;
    else next=Math.min(next,date);
  }
  return {kind,planted,mature,ripe,next};
}

// Recheck only when the month, tree maturity or work changes. A tree
// can be claimed by just one farmer. Claims are never saved on trees.
export function prepareOrchard(field,tick) {
  if(tick<field.orchardCheckAt)return;
  field.orchardCheckAt=(Math.floor(tick/DAYS_PER_MONTH)+1)*DAYS_PER_MONTH;
  const kind=FRUIT[field.crop], picking=[], planting=[];
  let mature=false;
  if(kind)for(const tree of field.trees){
    if(tree.planted==null){
      planting.push(tree);
      continue;
    }
    const date=matureAt(tree,kind);
    if(date>tick)field.orchardCheckAt=Math.min(field.orchardCheckAt,date);
    else {
      mature=true;
      if(harvestAt(tree,kind,tick)<=tick)picking.push(tree);
    }
  }
  for(const task of field.tasks){
    if(task.tree?.planted!=null && !picking.includes(task.tree))task.cancel();
  }
  // Finish the seasonal harvest and move it into storage before expanding
  // a large orchard. If storage is full, farmers can still plant saplings.
  const deliver=field.produce && field.bin;
  field.candidates=picking.length ? picking : deliver ? [] : planting;
  field.stage=!kind ? "Choose fruit" : picking.length ? "Harvesting" : deliver ? "Collecting fruit"
    : planting.length ? "Planting" : field.produce ? "Fruit awaiting storage" : mature ? "Mature" : "Growing";
}

export function tendTree(field,tree,tick) {
  if(tree.planted==null)tree.planted=tick;
  else {
    const kind=FRUIT[field.crop], date=harvestAt(tree,kind,tick);
    if(date<=tick){
      tree.picked=date;
      field.produce+=kind.yield;
    }
  }
  field.treeRevision=(field.treeRevision ?? 0)+1;
  field.orchardCheckAt=0;
  prepareOrchard(field,tick);
}
