import test from "node:test";
import assert from "node:assert/strict";
import { Trade, TRADE_POSTS, MERCHANTS, barter, settle, townMarket, valueOf, visitInterval } from "../src/systems/Trade.js";

const town = {name: "Chester", u: 0, v: 0, sites: [{type: "bakery"}, {type: "tavern"}, {type: "builders-workshop"}, {type: "granary"}]};
function post(type = "trading-post", orders = {"wooden furniture": {mode: "sell", reserve: 2}, bread: {mode: "buy"}}) {
  return {id: type, type, u: 100, v: 0, inventory: {output: {"wooden furniture": 6, logs: 3}}, trade: {orders}};
}
function roads() {
  const path = (from, to) => {
    const a = Array.isArray(from) ? from : [from.u, from.v], b = Array.isArray(to) ? to : [to.u, to.v];
    return path.blocked ? [] : [a, [(a[0] + b[0]) / 2, a[1] + 5], b];
  };
  path.revision = 0;
  return path;
}
const units = o => Object.values(o).reduce((a, b) => a + b, 0);
const worth = o => Object.entries(o).reduce((s, [k, n]) => s + n * valueOf(k), 0);

test("towns offer what their buildings make and want what they lack", () => {
  const m = townMarket(town);
  assert.ok(m.stock.bread > 0 && m.stock.ale > 0 && m.stock.planks > 0);
  assert.ok(m.wants.logs > 0 && m.wants.barley > 0);
  assert.equal(m.wants["wheat grain"], undefined, "granary supplies its own bakery");
});

test("barter is fair, respects the reserve and the merchant's cargo", () => {
  const m = townMarket(town); m.wants["wooden furniture"] = 10;
  const p = post();
  const deal = barter(m, p.inventory.output, p.trade.orders, MERCHANTS.packhorse.cargo, 100);
  assert.ok(deal.give["wooden furniture"] <= 4, "keeps 2 in reserve");
  assert.ok(worth(deal.take) <= worth(deal.give), "town never overpays");
  assert.ok(worth(deal.give) - worth(deal.take) < valueOf("wooden furniture"), "player not shortchanged by a whole unit");
  assert.ok(units(deal.give) <= 12 && units(deal.take) <= 12);
  assert.equal(barter(m, p.inventory.output, {bread: {mode: "hold"}}, 12, 100), null);
});

test("a cart carries more than a packhorse", () => {
  const m = townMarket(town); m.wants.logs = 100; m.stock.planks = 100;
  const stock = {logs: 100};
  const orders = {logs: {mode: "sell"}, planks: {mode: "buy"}};
  const small = barter(m, stock, orders, MERCHANTS.packhorse.cargo, 200);
  const big = barter(m, stock, orders, MERCHANTS.cart.cargo, 200);
  assert.equal(units(small.give), 12);
  assert.equal(units(big.give), 40);
});

test("settlement rechecks stock and post capacity so nothing is duplicated", () => {
  const m = townMarket(town); m.wants["wooden furniture"] = 10;
  const stock = {"wooden furniture": 6};
  const deal = barter(m, stock, {"wooden furniture": {mode: "sell"}, bread: {mode: "buy"}}, 12, 100);
  stock["wooden furniture"] = 1; // a hauler took some during the walk
  const before = units(stock) + units(m.stock);
  const done = settle(deal, m, stock, TRADE_POSTS["trading-post"].capacity);
  assert.equal(done.given["wooden furniture"], 1);
  assert.ok(units(stock) <= TRADE_POSTS["trading-post"].capacity);
  assert.ok(units(stock) >= 0 && Object.values(stock).every(n => n >= 0));
  assert.equal(units(stock) + units(m.stock), before - 1 + 0, "goods only change hands");
});

test("merchants walk the roads, trade on arrival and go home", () => {
  const path = roads(), trade = new Trade({towns: [town], path});
  trade.markets.get("Chester").wants["wooden furniture"] = 10;
  const p = post(), sites = [p];
  const events = [];
  trade.addEventListener("traded", e => events.push(e.detail));
  trade.update(sites, 0, .1);
  assert.equal(trade.merchants.length, 1);
  assert.equal(trade.merchants[0].kind, "packhorse");
  assert.equal(events.length, 0, "no exchange before arrival");
  assert.equal(p.inventory.output["wooden furniture"], 6);
  for (let d = 0; d < 400 && !events.length; d++) trade.update(sites, d, 1);
  assert.equal(events.length, 1);
  assert.ok(p.inventory.output.bread > 0);
  assert.equal(trade.merchants[0].stage, "returning");
  for (let d = 0; d < 400 && trade.merchants.length; d++) trade.update(sites, 400 + d, 1);
  assert.equal(trade.merchants.length, 0);
});

test("a market hall brings a covered cart", () => {
  const trade = new Trade({towns: [town], path: roads()});
  trade.update([post("trading-post"), post("market-hall")], 0, .1);
  assert.equal(trade.merchants[0].kind, "cart");
  assert.equal(trade.merchants[0].post.type, "market-hall");
});

test("no merchant without a finished, connected post with orders", () => {
  const path = roads(), trade = new Trade({towns: [town], path});
  trade.update([{...post(), construction: {}}], 0, 1);
  trade.update([post("trading-post", {bread: {mode: "hold"}})], 0, 1);
  path.blocked = true;
  trade.update([post()], 0, 1);
  assert.equal(trade.merchants.length, 0);
});

test("merchants re-route after road changes and turn back if the post goes", () => {
  const path = roads(), trade = new Trade({towns: [town], path});
  const p = post();
  trade.update([p], 0, .5);
  path.revision++;
  trade.update([p], 1, .5);
  assert.equal(trade.merchants[0].revision, 1);
  trade.update([], 2, .1);
  assert.equal(trade.merchants[0].stage, "returning");
});

test("trading is seasonal and survives save and load", () => {
  assert.ok(visitInterval(196) < visitInterval(15));
  const path = roads(), trade = new Trade({towns: [town], path});
  const p = post();
  trade.update([p], 0, .5);
  const json = JSON.parse(JSON.stringify(trade.serialize()));
  const copy = new Trade({towns: [town], path});
  copy.restore(json, id => id === p.id ? p : null);
  assert.equal(copy.merchants.length, 1);
  assert.equal(copy.merchants[0].post, p);
  assert.deepEqual(copy.markets.get("Chester").stock, trade.markets.get("Chester").stock);
  for (let d = 0; d < 400 && copy.log.length === 0; d++) copy.update([p], d, 1);
  assert.equal(copy.log.length, 1);
});
