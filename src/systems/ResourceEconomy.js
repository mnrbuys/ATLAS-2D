// Only finished goods count towards village targets. A load remains in its
// source buffer until handover, so moving it into storage never counts twice.
export const isHarbourWarehouse = site => site?.type === "small-harbour-warehouse" || site?.type === "harbour-warehouse";
export const isStore = site => isHarbourWarehouse(site) || site.type === "small-storehouse" || site.type === "storehouse";
export const priorities = ["Low", "Normal", "High"];
export const targets = [12, 24, 60, 120];
export const stockTotal = buffer => Object.values(buffer).reduce((sum,n)=>sum+n,0);

export const collectableGoods = def => def?.collectable ?? Object.keys(def?.recipe?.outputs ?? {});

export function goods(definitions) {
  const names = new Set();
  for (const def of Object.values(definitions)) {
    for (const item of collectableGoods(def)) names.add(item);
  }
  return [...names].sort();
}

export function stockRoom(village) {
  if (!village?.stockTargets || !Object.keys(village.stockTargets).length) return null;
  const room = new Map(Object.entries(village.stockTargets));
  for (const b of village.sites) {
    if (b.construction || b.npcTown || !b.inventory) continue;
    for (const item of Object.keys(b.inventory.output)) {
      if (room.has(item)) room.set(item,room.get(item)-b.inventory.output[item]);
    }
  }
  return room;
}

export function atTarget(recipe,room) {
  if (!room || !recipe) return false;
  for (const item in recipe.outputs) {
    if (room.has(item) && room.get(item) < recipe.outputs[item]) return true;
  }
  return false;
}

// A fresh ledger per scheduling pass also releases claims after cancellation,
// reassignment, demolition and save/load without serializing any task pointers.
export function reservations() {
  const held = new Map();
  return {
    free(source,item) {
      const quantity = Math.floor(source.inventory.output[item] ?? 0);
      return Math.max(0,quantity - (held.get(source)?.get(item) ?? 0));
    },
    reserve(task) {
      let row = held.get(task.source);
      if (!row) {
        row = new Map();
        held.set(task.source, row);
      }
      row.set(task.item,(row.get(task.item) ?? 0)+(task.load || task.want));
    }
  };
}

// Construct this only for the selected inspector. Count physical stock once,
// and show the part committed to any workshop or store as a separate column.
export function stockReport(village,selected) {
  const rows = new Map(), inbound = [];
  function row(item) {
    if (!rows.has(item)) rows.set(item,{item,stock:0,reserved:0});
    return rows.get(item);
  }
  for (const item of Object.keys(village.stockTargets ?? {})) row(item);
  for (const b of village.sites) {
    if (b.npcTown || b.construction || !b.inventory) continue;
    for (const [item,n] of Object.entries(b.inventory.output)) if (n>0) row(item).stock+=n;
  }
  for (const person of village.residents) {
    const task = person.farmTask;
    if (!task?.haul) continue;
    const quantity = task.load || task.want;
    row(task.item).reserved += quantity;
    if (task.site===selected) inbound.push({item:task.item,quantity,source:task.source.id,loaded:!!task.load});
  }
  return {rows:[...rows.values()].sort((a,b)=>a.item.localeCompare(b.item)),inbound};
}
