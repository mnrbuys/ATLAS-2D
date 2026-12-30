import { VESSELS, vesselsFor } from "./harbour.js";
import { isHarbourWarehouse, isStore, reservations, stockTotal } from "./ResourceEconomy.js";
import { valueOf } from "./Trade.js";

// Charter one round trip at a time. The downstream fair and foreign
// markets are abstract partners, independent of the overland town stocks.
export const MARKETS = {
  local: {name:"Local market", days:6, goods:["Wheat Grain", "Barley", "Bread", "Logs", "Planks", "Wool"]},
  normandy: {name:"Normandy", days:18, ocean:true, goods:["Salt", "Pottery", "Wheat Grain"]},
  flanders: {name:"Flanders", days:22, ocean:true, goods:["Tools", "Leather", "Ale", "Cloth", "Clothes"]},
  norway: {name:"Norway", days:36, ocean:true, goods:["Planks", "Iron Bloom", "Smoked Fish"]},
};

// A charter made at a warehouse uses only its own unclaimed exports.
// At a landing, use the nearest harbour stores first, then ordinary stores.
// Save the preferred location rather than an object or a transient site ID.
function stores(village, origin, preferred) {
  const sites = village.sites.filter(s => isStore(s) && !s.construction && !s.npcTown);
  if (!origin) return sites;
  const rank = s => {
    if (!isHarbourWarehouse(s)) return Number.MAX_VALUE;
    if (preferred && s.u0 === preferred[0] && s.v0 === preferred[1]) return -1;
    return ((s.u0+s.u1)/2-origin[0])**2 + ((s.v0+s.v1)/2-origin[1])**2;
  };
  return sites.sort((a,b) => rank(a)-rank(b));
}

function exportSites(village, warehouse, origin) {
  if (!warehouse) return stores(village, origin);
  return isHarbourWarehouse(warehouse) && stores(village).includes(warehouse) ? [warehouse] : [];
}
const price = item => valueOf(item.toLowerCase());

// Stop before either leg would require one more unit than the hold fits.
export function loadLimit(vessel, sell, buy) {
  return Math.min(vessel.cargo, Math.ceil((vessel.cargo+1)*price(buy)/price(sell))-1);
}

// The map and inspector use the same boundary for entering open water.
export function voyageProgress(trip, day) {
  const duration = MARKETS[trip.destination].ocean ? 4 : 3;
  const returning = day >= (trip.start + trip.due) / 2;
  const leg = Math.max(0, Math.min(day-trip.start, trip.due-day));
  return {duration, returning, leg, atSea:leg > duration, waiting:day >= trip.due};
}

function available(village) {
  const ledger = reservations();
  for (const person of village.residents) {
    if (person.farmTask?.haul) ledger.reserve(person.farmTask);
  }
  return ledger;
}

export function exportStock(village, warehouse) {
  const ledger = available(village), stock = {};
  for (const site of exportSites(village, warehouse)) {
    for (const item of Object.keys(site.inventory.output)) {
      const n = ledger.free(site, item);
      if (n) stock[item] = (stock[item] ?? 0) + n;
    }
  }
  return stock;
}

export function quote(village, berth, {kind, destination, sell, buy, quantity, warehouse}) {
  if (!berth?.ready || !berth.passage || !village.sites.some(s => s.berths?.includes(berth))) return null;
  if (village.voyages?.some(v => v.key === berth.key)) return null;
  if (!vesselsFor(berth.depth).includes(kind) || !Object.hasOwn(MARKETS, destination)) return null;
  const vessel = VESSELS[kind], market = MARKETS[destination];
  if (market.ocean && !vessel.ocean || !market.goods.includes(buy) || sell === buy) return null;
  const n = exportStock(village, warehouse)[sell];
  if (!Number.isInteger(n) || !Number.isInteger(quantity) || quantity < 1 || quantity > n || quantity > vessel.cargo) return null;
  const received = Math.floor(quantity * price(sell) / price(buy));
  if (received < 1 || received > vessel.cargo) return null;
  // Never load extra goods which would buy no additional whole units.
  return {kind, destination, sell, buy, sent: Math.ceil(received * price(buy) / price(sell)), received};
}

export function sail(village, berth, order, day) {
  const deal = quote(village, berth, order);
  if (!deal) return false;
  let remaining = deal.sent;
  const ledger = available(village);
  for (const site of exportSites(village, order.warehouse, berth.at)) {
    const count = Math.min(remaining, ledger.free(site, deal.sell));
    if (count) site.inventory.output[deal.sell] -= count;
    remaining -= count;
    if (!remaining) break;
  }
  const trip = {...deal, key:berth.key, edge:berth.edge, origin:berth.at, start:day,
    due:day + MARKETS[deal.destination].days, aboard:deal.received};
  if (order.warehouse) trip.warehouse = [order.warehouse.u0,order.warehouse.v0];
  (village.voyages ??= []).push(trip);
  berth.occupant = deal.kind;
  return true;
}

// The village owns cargo in transit, even if the player removes the quay.
// At capacity the remaining goods stay aboard until a store has room.
export function unload(village, day, buildings) {
  if (!village.voyages?.length) return false;
  let released = false;
  for (const trip of village.voyages) {
    if (day < trip.due) continue;
    for (const site of stores(village, trip.origin, trip.warehouse)) {
      const stock = site.inventory.output;
      const room = Math.max(0, Math.floor(buildings[site.type].capacity - stockTotal(stock)));
      const n = Math.min(trip.aboard, room);
      if (n) stock[trip.buy] = (stock[trip.buy] ?? 0) + n;
      trip.aboard -= n;
      if (!trip.aboard) break;
    }
    if (!trip.aboard) {
      released = true;
      village.lastLanding = {destination:trip.destination, buy:trip.buy, received:trip.received};
      for (const site of village.sites)
        for (const b of site.berths ?? []) if (b.key === trip.key) b.occupant = null;
    }
  }
  if (released) village.voyages = village.voyages.filter(t => t.aboard);
  return released;
}
