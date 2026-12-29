import test from "node:test";
import assert from "node:assert/strict";
import { BuildingManager, BUILDINGS } from "../src/systems/BuildingManager.js";
import { Calendar } from "../src/systems/Calendar.js";
import { supplyWorkshops } from "../src/systems/Haulage.js";
import { stockReport } from "../src/systems/ResourceEconomy.js";
import { serializeGame, applyGame } from "../src/systems/SaveGame.js";
import { Village } from "../src/systems/Villagers.js";
import { createSupplyPanel } from "../src/ui/SupplyPanel.js";

let next = 0;
function site(type, output = {}, count = 1) {
  return {type, id:++next, u0:1, v0:1, u1:2, v1:2, completion:100, activeDays:0, progress:0,
    workRate:count, inventory:{input:{},output}, crew:Array.from({length:count}, () => ({}))};
}

const path = () => [[0,0],[1,1]];
function setup(...sites) {
  const village = {sites, residents:sites.flatMap(b=>b.crew), workers:b=>b.crew};
  const population = {villages:[village], forSite:()=>village};
  const manager = new BuildingManager({}, {population, path});
  manager.buildings = sites;
  return {village,manager,ship:(days=1)=>supplyWorkshops(population, path, 0, days, BUILDINGS)};
}

test("claims persist between ticks and leave only unclaimed stock for a second workshop", () => {
  const logs = site("logging-camp",{Logs:5}), a = site("sawyer-yard"), b = site("firewood-yard");
  const {village,ship} = setup(logs,a,b);
  ship(.1);
  assert.equal(a.crew[0].farmTask.want,4);
  assert.equal(b.crew[0].farmTask.want,1);
  ship(.2);
  assert.deepEqual(stockReport(village,b),{rows:[{item:"Logs",stock:5,reserved:5}],
    inbound:[{item:"Logs",quantity:1,source:logs.id,loaded:true}]});
  assert.equal(logs.inventory.output.Logs,5);
  ship(.3);
  assert.equal(logs.inventory.output.Logs,0);
  assert.equal(a.inventory.input.Logs,4);
  assert.equal(b.inventory.input.Logs,1);
});

test("priority beats site order and stores, but does not steal an existing load", () => {
  const store = site("storehouse"), logs = site("logging-camp",{Logs:2});
  const a = site("sawyer-yard"), b = site("firewood-yard");
  const {ship} = setup(store,logs,a,b);
  b.supplyPriority = "High";
  ship(.1);
  assert.ok(!store.crew[0].farmTask && !a.crew[0].farmTask);
  b.supplyPriority = "Low";
  ship(.2);
  assert.ok(!a.crew[0].farmTask);
  b.productionPaused = true;
  ship();
  assert.equal(a.inventory.input.Logs,2);
  assert.deepEqual(b.inventory.input,{});
  assert.deepEqual(store.inventory.output,{});
});

test("a workshop missing a batch precedes top-ups, full workshops skip new claims", () => {
  const logs = site("logging-camp",{Logs:2}), a = site("sawyer-yard"), b = site("firewood-yard");
  a.inventory.input.Logs = 2;
  const {ship} = setup(logs,a,b);
  ship();
  assert.equal(b.inventory.input.Logs,2);
  b.inventory.output.Firewood = 16;
  logs.inventory.output.Logs = 4;
  ship();
  assert.equal(a.inventory.input.Logs,4);
  assert.equal(logs.inventory.output.Logs,2);
});

test("collection filters apply to new trips and capacity is checked again at delivery", () => {
  for (const type of ["storehouse","small-storehouse"]) {
    const logs = site("logging-camp",{Logs:12}), mill = site("windmill",{Flour:3}), store = site(type);
    store.collectItem = "Flour";
    const {ship} = setup(store,logs,mill);
    ship(.3);
    store.collectItem = "Logs";
    store.inventory.output.Stone = BUILDINGS[type].capacity - 1;
    ship();
    assert.equal(store.inventory.output.Flour,1);
    assert.equal(mill.inventory.output.Flour,2);
    delete store.inventory.output.Stone;
    ship();
    assert.equal(store.inventory.output.Logs,6);
    assert.equal(logs.inventory.output.Logs,6);
  }
  const logs = site("logging-camp",{Logs:6}), saw = site("sawyer-yard");
  const {ship} = setup(logs,saw);
  ship(.3);
  saw.inventory.input.Stone = 19;
  ship();
  assert.equal(saw.inventory.input.Logs,1);
  assert.equal(logs.inventory.output.Logs,5);
});

test("two mills share a village limit across fast-forward and resume without losing work", () => {
  const store = site("storehouse",{Flour:9},0), mill = site("windmill"), other = site("water-mill");
  const granary = site("granary",{"Wheat Grain":10},0);
  const {village,manager} = setup(store,mill,other,granary);
  village.stockTargets = {Flour:12};
  mill.inventory.input["Wheat Grain"] = other.inventory.input["Wheat Grain"] = 4;
  other.progress = 2;
  manager.advance(100);
  assert.equal(mill.inventory.output.Flour,2);
  assert.equal(other.progress,2);
  assert.equal(other.inventory.input["Wheat Grain"],4);
  manager.advance(101);
  assert.equal(granary.inventory.output["Wheat Grain"],10);
  store.inventory.output.Flour--;
  mill.productionPaused = true;
  manager.advance(103);
  assert.equal(other.inventory.output.Flour,2);
  assert.equal(other.progress,0);
  assert.equal(stockReport(village,other).rows.find(r=>r.item==="Flour").stock,12);
});

test("grain and logs feed a working bread chain, moving flour to storage does not reset the limit", () => {
  const grain = site("granary",{"Wheat Grain":4},0), wood = site("logging-camp",{Logs:2},0);
  const mill = site("windmill"), yard = site("firewood-yard"), bakery = site("bakery",{},2);
  const store = site("storehouse");
  store.collectItem = "Flour";
  const {village,manager} = setup(grain,wood,mill,yard,store,bakery);
  village.stockTargets = {Flour:12};
  store.inventory.output.Flour = 10;
  bakery.productionPaused = true;
  manager.advance(4);
  manager.advance(8);
  assert.equal(store.inventory.output.Flour,12);
  assert.equal(mill.inventory.output.Flour,0);
  assert.equal(mill.inventory.input["Wheat Grain"],2);
  bakery.productionPaused = false;
  manager.advance(12);
  assert.equal(bakery.inventory.output.Bread,6);
  assert.equal(store.inventory.output.Flour,8);
  assert.equal(mill.inventory.output.Flour,2);
  assert.equal(yard.inventory.output.Firewood,6);
});

test("save and load retain policies, ignore invalid settings and support older saves", () => {
  const store = site("storehouse",{Flour:6}), bakery = site("bakery");
  const village = new Village("Hill", [store,bakery], 10);
  store.collectItem = "Flour";
  bakery.supplyPriority = "High";
  village.stockTargets = {Bread:24};
  const baseline = {buildings:[],fields:[],sections:[],roads:new Set()};
  const data = JSON.parse(JSON.stringify(serializeGame({
    buildings:{buildings:village.sites}, fields:{fields:[]}, population:{villages:[village]},
    roadManager:{placedRoads:[]}, calendar:new Calendar(), camera:{}, baseline,
  })));
  function load() {
    const buildings = Object.assign(new EventTarget(),{create:type=>site(type),select(){}});
    const population = {villages:[]};
    assert.deepEqual(applyGame(data, {buildings, fields:{select(){}}, population, calendar:new Calendar(), baseline}),[]);
    return population.villages[0];
  }
  const result = load();
  assert.equal(result.sites[0].collectItem,"Flour");
  assert.equal(result.sites[0].inventory.output.Flour,6);
  assert.equal(result.sites[1].supplyPriority,"High");
  assert.deepEqual(result.stockTargets,{Bread:24});
  data.villages[0].stockTargets = {Flour:-1,Unknown:12};
  data.buildings[1].supplyPriority = "Urgent";
  data.buildings[0].collectItem = "Unknown";
  const invalid = load();
  assert.deepEqual(invalid.stockTargets,{});
  assert.equal(invalid.sites[0].collectItem,undefined);
  assert.equal(invalid.sites[1].supplyPriority,undefined);
  delete data.villages[0].stockTargets;
  delete data.buildings[1].supplyPriority;
  delete data.buildings[0].collectItem;
  assert.deepEqual(load().stockTargets,{});
});

test("inspector switches policies between sites, shows inbound goods and clears limits", t => {
  class Element extends EventTarget {
    children = [];
    parentElement = {};
    add(child) { this.append(child); }
    append(child) { this.children.push(child); }
    replaceChildren() { this.children = []; }
    insertRow() { const row = new Element(); this.append(row); return row; }
  }
  globalThis.document = {createElement:()=>new Element()};
  globalThis.Option = class { constructor(text,value) { Object.assign(this,{text,value}); } };
  t.after(()=>{delete globalThis.document;delete globalThis.Option;});
  const controls = {};
  const el = id => controls[id] ??= new Element();
  const choose = (id,value) => {
    el(id).value = value;
    el(id).dispatchEvent(new Event("change"));
  };
  const store = site("storehouse",{Flour:4,Bread:11}), bakery = site("bakery");
  const {village,ship} = setup(store,bakery);
  let selected = bakery;
  const refresh = () => update(selected,village);
  const update = createSupplyPanel(el,refresh);
  ship(.3);
  refresh();
  assert.match(el("chain").textContent,/Windmill/);
  assert.match(el("inbound").textContent,/Carrying 4 × Flour/);
  choose("priority","High");
  choose("limit","12");
  assert.equal(bakery.supplyPriority,"High");
  assert.equal(refresh(),true);
  selected = store;
  refresh();
  assert.equal(el("limit").parentElement.hidden,true);
  assert.equal(el("priority").parentElement.hidden,true);
  assert.equal(el("inbound").textContent,"");
  choose("collect","Flour");
  assert.equal(store.collectItem,"Flour");
  selected = bakery;
  refresh();
  assert.equal(el("limit").value,"12");
  choose("limit","");
  assert.equal(refresh(),false);
  assert.deepEqual(village.stockTargets,{});
});

test("a reserved nearby source is skipped before pathfinding, unreachable stock stays put", () => {
  const a = site("sawyer-yard"), b = site("firewood-yard");
  const nearby = site("logging-camp",{Logs:4}), far = site("logging-camp",{Logs:2});
  const {village} = setup(nearby,far,a,b);
  const route = (from,to) => {
    assert.ok(from !== b || to !== nearby, "reserved source should not be routed again");
    return from === a && to === far ? [] : path();
  };
  supplyWorkshops({villages:[village]},route,0,.1,BUILDINGS);
  assert.equal(a.crew[0].farmTask.source,nearby);
  assert.equal(b.crew[0].farmTask.source,far);
  b.crew[0].farmTask.cancel();
  supplyWorkshops({villages:[village]},()=>[],0,1,BUILDINGS);
  assert.equal(far.inventory.output.Logs,2);
  assert.equal(b.crew[0].farmTask,null);
});
