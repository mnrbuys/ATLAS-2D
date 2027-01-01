// Overland trade between NPC towns and the player's settlement (barter only).
//
// Tiers
//   · Trading post — small; visited by a walker leading a packhorse.
//   · Market hall  — houses market stalls; also receives a covered cart.
// Player-chartered voyages use these barter values in Shipping.js.
//
// Rules
//   · Goods are swapped by barter value; no currency exists.
//   · Exchange happens only when the merchant stands at the post, against
//     the post's own stock, so nothing is lost or duplicated in transit.
//   · The player sets Buy / Sell / Hold and a reserve per good at the post.
//   · Merchants follow the real road network via an injected path finder and
//     re-route when roads change, as haulers do.

export const TRADE_POSTS = Object.freeze({
  "market-stall": {name: "Market Stall", capacity: 20, merchants: ["packhorse"]},
  "trade-house": {name: "Market Hall", capacity: 60, merchants: ["cart"]},
  "trading-post": {name: "Trading Post", capacity: 24, merchants: ["packhorse"]},
  "market-hall": {name: "Market Hall", capacity: 120, merchants: ["packhorse", "cart"]},
});

export const MERCHANTS = Object.freeze({
  packhorse: {name: "Walker with packhorse", cargo: 12, speed: 1},
  cart: {name: "Covered cart", cargo: 40, speed: .8},
});

// Barter value of one unit, in a common reckoning. Unlisted goods are worth 1.
export const VALUES = Object.freeze({
  "wheat grain": 1, "barley": 1, "rye": 1, "flax": 1.5, "logs": 1, "planks": 2,
  "wooden shingles": 2, "wooden goods": 3, "wooden furniture": 6, "bread": 2,
  "ale": 2, "wool": 2, "cloth": 4, "clothes": 6, "carcasses": 4, "game": 3, "charcoal": 2, "stone": 1.5,
  "clay": 1, "hides": 3, "tools": 6,
});
export const valueOf = (item, values = VALUES) => values[item] ?? values[item.toLowerCase()] ?? 1;

// Days between visits: frequent in the trading season, rare in winter.
export function visitInterval(dayOfYear) {
  const season = Math.cos((dayOfYear - 196) / 365 * 2 * Math.PI); // peaks mid-July
  return Math.round(40 - 25 * season); // ~15 days in summer, ~65 in winter
}

// What an NPC town has spare and what it wants, from the buildings it has.
const PRODUCES = {"bakery": "bread", "granary": "wheat grain", "barn": "barley",
  "tavern": "ale", "builders-workshop": "planks", "farmhouse": "wool", "weaver": "cloth", "tailor": "clothes"};
const WANTS = {"tavern": "barley", "bakery": "wheat grain", "builders-workshop": "logs",
  "weaver": "wool", "tailor": "cloth", "school": "wooden goods", "timber-church": "wooden shingles", "stone-church": "charcoal",
  "farmhouse": "tools"};
export function townMarket(town) {
  const stock = {}, wants = {};
  for (const site of town.sites ?? []) {
    const p = PRODUCES[site.type], w = WANTS[site.type];
    if (p) stock[p] = (stock[p] ?? 0) + 10;
    if (w && w !== p) wants[w] = (wants[w] ?? 0) + 8;
  }
  for (const item of Object.keys(wants)) if (stock[item]) delete wants[item];
  // Generated towns use the same title-cased goods as production and hauling.
  if (town.npc) {
    for (const list of [stock,wants]) for (const item of Object.keys(list)) {
      list[item.replace(/\b[a-z]/g, c=>c.toUpperCase())] = list[item];
      delete list[item];
    }
  }
  return {name: town.name, stock, wants, base: {...stock}, demand: {...wants}};
}

// Towns slowly regrow what they produce and develop fresh demand.
export function replenish(market, days) {
  for (const [item, cap] of Object.entries(market.demand ?? {})) {
    market.wants[item] = Math.min(cap, (market.wants[item] ?? 0) + cap * days / 60);
  }
  for (const [item, base] of Object.entries(market.base)) {
    market.stock[item] = Math.min(base, (market.stock[item] ?? 0) + base * days / 60);
  }
}

const floor = n => Math.max(0, Math.floor(n));

// Choose a fair swap. `orders[item] = {mode: "buy"|"sell"|"hold", reserve}`.
// Returns {give, take}: `give` leaves the post, `take` arrives at it.
export function barter(market, postStock, orders, cargo, roomAtPost, values = VALUES) {
  const offer = [], demand = [];
  for (const [item, order] of Object.entries(orders)) {
    if (order.mode === "sell") {
      const spare = floor((postStock[item] ?? 0) - (order.reserve ?? 0));
      const want = floor(market.wants[item] ?? 0);
      if (spare && want) offer.push({item, n: Math.min(spare, want)});
    } else if (order.mode === "buy") {
      const have = floor(market.stock[item] ?? 0);
      if (have) demand.push({item, n: have});
    }
  }
  // A player order pairs one export and one import. Find the largest exact
  // exchange that fits after releasing the outgoing stock, even at a full post.
  if (offer.length===1 && demand.length===1) {
    const [sell]=offer, [buy]=demand;
    for(let n=Math.min(sell.n,cargo);n>0;n--){
      const value=n*valueOf(sell.item,values), quantity=value/valueOf(buy.item,values);
      if(Number.isInteger(quantity) && quantity<=Math.min(buy.n,cargo,roomAtPost+n))
        return {give:{[sell.item]:n},take:{[buy.item]:quantity},value};
    }
    return null;
  }
  // Higher-value goods first so a small load carries the most worth.
  const byValue = (a, b) => valueOf(b.item, values) - valueOf(a.item, values);
  offer.sort(byValue); demand.sort(byValue);
  const give = {}, take = {};
  let outValue = 0, inValue = 0, outUnits = 0, inUnits = 0;
  for (const o of offer) {
    const n = Math.min(o.n, cargo - outUnits);
    if (n <= 0) break;
    give[o.item] = n; outUnits += n; outValue += n * valueOf(o.item, values);
  }
  // Buy up to the value given, within cargo and the room at the post.
  const room = Math.min(cargo, floor(roomAtPost + outUnits));
  for (const d of demand) {
    const unit = valueOf(d.item, values);
    const n = Math.min(d.n, room - inUnits, Math.floor((outValue - inValue) / unit + 1e-9));
    if (n <= 0) continue;
    take[d.item] = n; inUnits += n; inValue += n * unit;
  }
  // Trim sold goods so the town never pays more than it receives.
  for (const o of [...offer].reverse()) {
    const unit = valueOf(o.item, values);
    while (give[o.item] && outValue - unit >= inValue && inUnits + outUnits > 0 && outValue - inValue >= unit) {
      give[o.item]--; outValue -= unit; outUnits--;
      if (!give[o.item]) delete give[o.item];
    }
  }
  if (!Object.keys(give).length && !Object.keys(take).length) return null;
  return {give, take, value: Math.min(outValue, inValue)};
}

// Apply an agreed swap. Rechecks stock at handover so concurrent hauling can't
// overdraw the post; anything no longer available is simply not exchanged.
export function settle(deal, market, postStock, capacity) {
  const total = () => Object.values(postStock).reduce((a, b) => a + b, 0);
  const given = {}, taken = {};
  for (const [item, n] of Object.entries(deal.give)) {
    const k = Math.min(n, floor(postStock[item] ?? 0));
    if (!k) continue;
    postStock[item] -= k; given[item] = k;
    market.wants[item] = Math.max(0, (market.wants[item] ?? 0) - k);
  }
  for (const [item, n] of Object.entries(deal.take)) {
    const k = Math.min(n, floor(market.stock[item] ?? 0), floor(capacity - total()));
    if (!k) continue;
    market.stock[item] -= k; taken[item] = k;
    postStock[item] = (postStock[item] ?? 0) + k;
  }
  return {given, taken};
}

// Follow a path of world points at `speed` tiles/day scaled by road speed.
function advance(trip, days, speedAt) {
  while (days > 0 && trip.travel < trip.path.length - 1) {
    const a = trip.path[Math.floor(trip.travel)], b = trip.path[Math.floor(trip.travel) + 1];
    const leg = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6;
    const rate = trip.speed * (trip.path.speeds?.[Math.floor(trip.travel)] ?? speedAt?.(...a) ?? 1) / leg;
    const frac = trip.travel % 1, step = Math.min(1 - frac, days * rate);
    trip.travel = Math.floor(trip.travel) + frac + step;
    if (step >= 1 - frac - 1e-9) trip.travel = Math.round(trip.travel);
    days -= step / rate;
  }
  const i = Math.floor(trip.travel), t = trip.travel - i, a = trip.path[i], b = trip.path[Math.min(i + 1, trip.path.length - 1)];
  trip.position = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  return trip.travel >= trip.path.length - 1;
}

export class Trade extends EventTarget {
  // path(from, to) -> [[x,y],...] along roads (empty when unreachable);
  // path.revision changes when roads change; speedAt(x,y) -> road speed.
  constructor({towns = [], path, speedAt, pace = 1} = {}) {
    super();
    this.pace = pace; this.path = path; this.speedAt = speedAt;
    this.markets = new Map(towns.map(t => [t.name, townMarket(t)]));
    this.towns = new Map(towns.map(t => [t.name, t]));
    this.merchants = [];
    this.nextVisit = new Map();
    this.log = [];
  }

  posts(sites) {
    return sites.filter(s => TRADE_POSTS[s.type] && !s.npcTown && !s.construction);
  }

  update(sites, day, days, dayOfYear = day % 360) {
    const posts = this.posts(sites).filter(p=>p.trade?.orders && !p.productionPaused &&
      Object.values(p.trade.orders).some(o=>o.mode==="sell") &&
      Object.values(p.trade.orders).some(o=>o.mode==="buy"));
    for (const m of this.markets.values()) {
      if (m.depleted) replenish(m, days);
    }
    if (!posts.length && !this.merchants.length) return;
    posts.sort((a,b)=>TRADE_POSTS[b.type].capacity-TRADE_POSTS[a.type].capacity);
    for (const [name, town] of this.towns) {
      if ((this.nextVisit.get(name) ?? 0) > day || this.merchants.some(m=>m.town===name)) continue;
      for (const post of posts) {
        if (post.trade.town && post.trade.town !== name) continue;
        const kind = TRADE_POSTS[post.type].merchants.at(-1);
        const spec = MERCHANTS[kind];
        const route = this.route(town,post);
        if (!route?.length) continue;
        this.nextVisit.set(name, day + visitInterval(dayOfYear));
        this.merchants.push({town: name, kind, post, stage: "outbound", path: route, travel: 0,
          position: route[0], speed: spec.speed * this.pace, revision: this.path.revision, cargo: {}});
        this.dispatchEvent(new CustomEvent("merchant", {detail: {town: name, kind, post}}));
        break;
      }
    }
    for (const m of [...this.merchants]) this.#step(m, sites, day, days);
  }

  #routes = new WeakMap();
  route(town,post) {
    const cached=this.#routes.get(post);
    if(cached?.town===town && cached.revision===this.path.revision)return cached.path;
    const path=this.path([town.u,town.v],post);
    this.#routes.set(post,{town,revision:this.path.revision,path});
    return path;
  }

  #step(m, sites, day, days) {
    if (m.stage === "outbound") {
      const order=m.post.trade;
      if (!sites.includes(m.post) || !order?.orders || m.post.productionPaused ||
          (order.town && order.town!==m.town)) return this.#turnBack(m);
    }
    if (m.revision !== this.path.revision) {
      const to = m.stage === "outbound" ? m.post : [this.towns.get(m.town).u, this.towns.get(m.town).v];
      const route = this.path(m.position, to);
      if (!route?.length) {
        if (m.stage === "outbound") return this.#turnBack(m);
        this.merchants.splice(this.merchants.indexOf(m),1);
        return;
      }
      Object.assign(m, {path: route, travel: 0, revision: this.path.revision});
    }
    if (!advance(m, days, this.speedAt)) return;
    if (m.stage === "outbound") {
      const market = this.markets.get(m.town), post = m.post, spec = TRADE_POSTS[post.type];
      const stock = post.inventory.output;
      const room = spec.capacity - Object.values(stock).reduce((a, b) => a + b, 0);
      const deal = barter(market, stock, post.trade.orders, MERCHANTS[m.kind].cargo, room);
      const done = deal ? settle(deal, market, stock, spec.capacity) : {given: {}, taken: {}};
      if (deal) market.depleted = true;
      m.cargo = done.given;
      const entry = {day, town: m.town, kind: m.kind, post: post.id, ...done};
      this.log.push(entry); this.log = this.log.slice(-30);
      this.dispatchEvent(new CustomEvent("traded", {detail: entry}));
      this.#turnBack(m);
    } else {
      this.merchants.splice(this.merchants.indexOf(m), 1);
    }
  }

  #turnBack(m) {
    const town = this.towns.get(m.town);
    const route = this.path(m.position, [town.u, town.v]);
    if (!route?.length) { this.merchants.splice(this.merchants.indexOf(m), 1); return; }
    Object.assign(m, {stage: "returning", path: route, travel: 0, revision: this.path.revision});
  }

  serialize(idOf = s => s?.id) {
    return {
      markets: [...this.markets].map(([name, m]) => [name, m]),
      nextVisit: [...this.nextVisit],
      merchants: this.merchants.map(({path, ...m}) => ({...m, post: idOf(m.post)})),
      log: this.log,
    };
  }

  restore(data, siteById) {
    this.markets = new Map([...this.towns].map(([name,t])=>[name,townMarket(t)]));
    this.#routes = new WeakMap();
    data ??= {};
    for (const [name, m] of data.markets ?? []) if (this.markets.has(name)) this.markets.set(name, m);
    this.nextVisit = new Map(data.nextVisit ?? []);
    this.log = data.log ?? [];
    this.merchants = (data.merchants ?? []).map(m => ({...m, post: siteById(m.post), revision: -1}))
      .filter(m => this.towns.has(m.town) && (m.post || m.stage === "returning"));
  }
}
