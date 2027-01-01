import { unproject } from "../world/grid.js";
import { collectableGoods, atTarget, isStore, priorities, reservations, stockRoom, stockTotal as total } from "./ResourceEconomy.js";
import { travel } from "./Footpaths.js";
import { alternatives } from "./production.js";

// Workers fetch their own ingredients. A trip runs from the workplace to
// the nearest store, granary, barn or producing building that holds the
// item, then back. Stock stays in the source until the load is handed over,
// so an interrupted or saved trip never loses or duplicates goods.
// Recipe buildings fetch their recipe inputs; service buildings such as the
// tavern fetch the goods they keep on hand (`stocks`).
const isMarket = site => site.type === "trade-house" || site.type === "market-stall";
export const LOAD = 6;
const BUFFER_BATCHES = 2;

// Stores hold anything; any other building only gives up what it makes.
export function canSupply(site, item, defs) {
  const def = defs[site.type];
  if (!def || site.construction || site.npcTown || !site.inventory?.output) return false;
  return isMarket(site) || def.role === "Storage" || def.role === "Logistics" || Object.hasOwn(def.recipe?.outputs ?? {}, item);
}

// What a workplace fetches. A firewood input also accepts charcoal.
export function wanted(def) {
  const items = def?.recipe?.inputs ?? def?.stocks ?? null;
  if (!items) return null;
  const all = {...items};
  for (const [item, amount] of Object.entries(items))
    for (const option of alternatives(item)) all[option] ??= amount;
  return all;
}

// Ingredients this workplace is short of, scarcest first. Aim to keep two
// batches on hand without overfilling the input buffer.
export function shortfalls(site, recipe, capacity, inFlight = []) {
  const input = site.inventory.input;
  const room = capacity - total(input) - inFlight.reduce((n, t) => n + t.want, 0);
  // Wool and flax (or cloth and hides) share one two-batch buffer.
  // Include claims in flight so two workers cannot reserve both alternatives.
  if(recipe.anyInput){
    const items=Object.keys(recipe.inputs);
    const batches=items.reduce((n,item)=>n+(input[item]??0),0)+inFlight.reduce((n,t)=>n+t.want,0);
    const want=Math.min(LOAD,room,BUFFER_BATCHES-batches);
    return want>0 ? items.map(item=>({item,want,ratio:batches})) : [];
  }
  const needs = [];
  for (const [item, amount] of Object.entries(recipe.inputs)) {
    // Firewood and charcoal fill one fuel buffer. Ask for firewood first and
    // fall back to charcoal when no firewood can be fetched.
    const options = alternatives(item);
    const have = options.reduce((n, o) => n + (input[o] ?? 0), 0);
    const coming = inFlight.filter(t => options.includes(t.item)).reduce((n, t) => n + t.want, 0);
    const need = amount * BUFFER_BATCHES - have - coming;
    const want = Math.min(LOAD, need, room);
    if (want > 0) for (const option of options) needs.push({item:option, want, ratio:(have + coming) / amount});
  }
  return needs.sort((a, b) => a.ratio - b.ratio);
}

function claim(worker, site, item, want, sources, path, ledger, storageCapacity = null) {
  const from = worker.walkPosition ?? site;
  let best = null, steps = Infinity;
  for (const source of sources) {
    if (source === site) continue;
    const free = ledger.free(source, item);
    if (!free) continue;
    const approach = path(from, source);
    if (!approach.length) continue;
    const delivery = path(source, site);
    if (!delivery.length || approach.length + delivery.length >= steps) continue;
    steps = approach.length + delivery.length;
    best = {source, approach, free};
  }
  if (!best) return false;
  const {source, approach} = best;
  want = Math.min(want, best.free);
  worker.farmTask = {
    haul:true, worker, site, source, item, want, load:0, from, target:source, storageCapacity,
    path:approach, position:approach[0], travel:0, revision:path.revision, action:"Fetching " + item,
    cancel() {
      worker.walkPosition = unproject(...this.position);
      this.load = 0;
      if (worker.farmTask === this) worker.farmTask = null;
    },
  };
  ledger.reserve(worker.farmTask);
  return true;
}

function haul(task, path, days, capacity) {
  if (task.revision !== path.revision) {
    const detour = path.repair(task.path, task.travel, task.from, task.target);
    if (!detour) return task.cancel();
    task.path = detour;
    task.revision = path.revision;
  }
  days -= travel(task, days, path.speedAt);
  if (task.travel < task.path.length-1) return;
  if (!task.load) {
    const stock = Math.floor(task.source.inventory.output[task.item] ?? 0);
    const delivery = path(task.source, task.site);
    if (!stock || !delivery.length) return task.cancel();
    task.load = Math.min(task.want, stock);
    Object.assign(task, {from:task.source, target:task.site, path:delivery, travel:0, action:"Carrying " + task.item});
    travel(task, days, path.speedAt);
    if (task.travel < delivery.length-1) return;
  }
  // Household consumption and other simulation systems can change the
  // physical stock during a trip. Recheck both buffers at handover.
  const output = task.source.inventory.output;
  // Storehouse stock goes into the output buffer, where consumers look for it.
  const storage = task.storageCapacity != null;
  const destination = storage ? task.site.inventory.output : task.site.inventory.input;
  const room = Math.max(0, Math.floor(capacity - total(destination)));
  const count = Math.min(task.load, Math.floor(output[task.item] ?? 0), room);
  if (count > 0) {
    output[task.item] -= count;
    destination[task.item] = (destination[task.item] ?? 0) + count;
  }
  task.cancel();
}

// Collect producer outputs and designated crops and animal products from barns and granaries.
function collectForStore(worker, site, sites, defs, capacity, inFlight, path, ledger) {
  const room = capacity - total(site.inventory.output) - inFlight.reduce((n, task) => n + task.want, 0);
  if (room < 1) return false;
  const candidates = new Map();
  for (const source of sites) {
    if (source === site || (isMarket(site) ? isMarket(source) : isStore(source))) continue;
    const items = isStore(source) || isMarket(source) ? Object.keys(source.inventory.output) : collectableGoods(defs[source.type]);
    for (const item of items) {
      // Storekeepers may collect imports and discontinued exports.
      if (isMarket(source) && source.trade?.orders?.[item]?.mode === "sell") continue;
      if (isMarket(site) && site.trade?.orders?.[item]?.mode !== "sell") continue;
      if (site.collectItem && site.collectItem !== item) continue;
      const stock = ledger.free(source, item);
      if (stock < 1) continue;
      const group = candidates.get(item) ?? {sources:[], stock:0};
      group.sources.push(source);
      group.stock = Math.max(group.stock, stock);
      candidates.set(item, group);
    }
  }
  for (const [item, {sources}] of [...candidates].sort((a, b) => b[1].stock - a[1].stock)) {
    if (claim(worker, site, item, Math.min(LOAD, room), sources, path, ledger, capacity)) return true;
  }
  return false;
}

// Returns false when there is no settlement or path network to walk on.
export function supplyWorkshops(population, path, start, end, defs) {
  if (!population?.villages || !path) return false;
  const days = end - start;
  for (const village of population.villages) {
    const sites = village.sites.filter(b => !b.construction && !b.npcTown && b.inventory);
    // Let consumers fetch ingredients before storehouse workers collect stock.
    const present = new Set(sites);
    // Build candidates lazily and recheck unclaimed quantities when assigning.
    const byItem = new Map();
    function suppliers(item) {
      if (!byItem.has(item)) byItem.set(item, sites.filter(b =>
        (b.inventory.output[item] ?? 0) >= 1 && canSupply(b, item, defs)));
      return byItem.get(item);
    }
    // Rebuild all claims first. A change of priority never steals a load
    // from a worker already on the road.
    const ledger = reservations(), room = stockRoom(village);
    const plans = [];
    for (const site of sites) {
      const def = defs[site.type], inputs = wanted(def), storage = isStore(site) || isMarket(site);
      if (!(def?.capacity > 0) || (!storage && (!inputs || !Object.keys(inputs).length))) continue;
      const workers = village.workers(site);
      if (!workers.length) continue;
      const flight = [];
      for (const worker of workers) {
        const task = worker.farmTask;
        if (!task?.haul) continue;
        if (task.site !== site || !present.has(task.source) || site.productionPaused ||
            (isMarket(site) && site.trade?.orders?.[task.item]?.mode !== "sell")) {
          task.cancel();
          continue;
        }
        ledger.reserve(task);
        flight.push(task);
      }
      if (site.productionPaused) continue;
      const blocked = atTarget(def.recipe, room) || (def.recipe?.outputs &&
        total(site.inventory.output) + total(def.recipe.outputs) > def.capacity);
      const available = workers.some(worker => !worker.farmTask && !worker.buildTask);
      const needs = storage || blocked || !available ? [] : shortfalls(site, def.recipe ?? {inputs}, def.capacity, flight);
      if (!flight.length && !storage && !needs.length) continue;
      // Within one priority, serve missing ingredients before topping up.
      const rank = storage ? -1 : 2 * priorities.indexOf(site.supplyPriority ?? "Normal")
        + Number(needs[0]?.ratio < 1);
      plans.push({site, workers, def, inputs, storage, flight, rank, needs});
    }
    plans.sort((a,b) => b.rank - a.rank);
    for (const plan of plans) {
      const {site, workers, def, inputs, storage, flight} = plan;
      let needs = plan.needs;
      for (const worker of workers) {
        if (worker.farmTask || worker.buildTask) continue;
        if (storage) {
          if (!collectForStore(worker, site, sites, defs, def.capacity, flight, path, ledger)) continue;
        } else {
          if (!needs.length) break;
          for (const need of needs) {
            const sources = suppliers(need.item);
            if (sources.length && claim(worker, site, need.item, need.want, sources, path, ledger)) break;
          }
          if (!worker.farmTask) continue;
        }
        flight.push(worker.farmTask);
        if (!storage) needs = shortfalls(site, def.recipe ?? {inputs}, def.capacity, flight);
      }
    }
    // Commit deliveries only once every site has scheduled its workers.
    for (const {flight,def} of plans) {
      for (const task of flight) haul(task, path, days, def.capacity);
    }
  }
  return true;
}
