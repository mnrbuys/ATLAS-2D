import {atTarget, stockTotal as total} from "./ResourceEconomy.js";

// Fuel is interchangeable: any recipe that burns firewood can burn charcoal
// instead. Firewood goes on the fire first; charcoal only when there is none.
export const FUEL_SUBSTITUTES = Object.freeze({Firewood: Object.freeze(["Charcoal"])});
export const alternatives = item => [item, ...(FUEL_SUBSTITUTES[item] ?? [])];
const held = (item, input, sources) => sources.reduce((sum, b) => sum + (b.inventory.output[item] ?? 0), input[item] ?? 0);

// Move a whole set of missing ingredients or nothing. The caller supplies
// only completed buildings belonging to the same settlement.
export function takeProductionInputs(sources, missing) {
  const buffers = sources.map(site => site.inventory.output);
  if (missing.some(([item, amount]) => buffers.reduce((sum, b) => sum + (b[item] ?? 0), 0) < amount)) return false;
  for (const [item, amount] of missing) {
    let left = amount;
    for (const buffer of buffers) {
      if (!left) break;
      const take = Math.min(left, buffer[item] ?? 0);
      if (take) buffer[item] -= take;
      left -= take;
    }
  }
  return true;
}

// An alternative recipe spends exactly one ingredient per batch. Use stock
// already delivered before drawing from local sources in a pathless world.
export function batchInputs(recipe,input,sources=[]){
  const entries=Object.entries(recipe.inputs);
  if(!recipe.anyInput)return entries;
  const choice=entries.find(([item,n])=>(input[item]??0)>=n) ??
    entries.find(([item,n])=>sources.reduce((sum,b)=>sum+(b.inventory.output[item]??0),input[item]??0)>=n);
  return choice ? [choice] : null;
}

// Concrete ingredients for the next batch of a fixed recipe. A fuel input
// takes whichever fuel is already delivered, then whichever the settlement
// holds, firewood first. Otherwise it keeps the named item so the caller
// finds it missing.
export function resolveInputs(recipe, input, sources = []) {
  return Object.entries(recipe.inputs).map(([item, amount]) => {
    const options = alternatives(item);
    if (options.length === 1) return [item, amount];
    const pick = options.find(o => (input[o] ?? 0) >= amount) ??
      options.find(o => held(o, input, sources) >= amount) ?? item;
    return [pick, amount];
  });
}

// Nothing is conjured. Every ingredient must already sit in the input
// buffer (carried in by the building's workers, see Haulage.js) or, when no
// path network exists yet, be drawn from real stock in `sources`.
export function advanceProduction(building, recipe, capacity, days, sources = [], room = null) {
  const {workRate, inventory} = building;
  if (building.productionPaused || building.construction || building.npcTown || !(workRate > 0) || !(days > 0)) return;
  const {input, output} = inventory;
  const outputs = Object.entries(recipe.outputs);
  const batchSize = total(recipe.outputs);
  let work = days * workRate;
  while (work > 0 && total(output) + batchSize <= capacity && !atTarget(recipe,room)) {
    const inputs = recipe.anyInput ? batchInputs(recipe,input,sources) : resolveInputs(recipe,input,sources);
    if(!inputs)break;
    const missing = inputs.map(([item, amount]) => [item, Math.max(0, amount - (input[item] ?? 0))]).filter(([, amount]) => amount > 0);
    if (total(input) + missing.reduce((sum, [, amount]) => sum + amount, 0) > capacity) break;
    if (missing.length && !takeProductionInputs(sources, missing)) break;
    for (const [item, amount] of missing) input[item] = (input[item] ?? 0) + amount;
    const needed = Math.max(0, recipe.days - building.progress);
    const spent = Math.min(work, needed);
    building.activeDays += spent / workRate;
    work -= spent;
    if (spent < needed) {
      building.progress += spent;
      break;
    }
    building.progress = 0;
    for (const [item, amount] of inputs) input[item] -= amount;
    for (const [item, amount] of outputs) {
      output[item] = (output[item] ?? 0) + amount;
      if (room?.has(item)) room.set(item,room.get(item)-amount);
    }
  }
}
