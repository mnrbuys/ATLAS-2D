import test from "node:test";
import assert from "node:assert/strict";
import { legacyPlaces, places } from "../src/world/geography.js";
import { historicalTowns, townLinks } from "../src/world/historical-towns.js";
import { unproject, project } from "../src/world/grid.js";
import { tileToGeo } from "../src/world/britain.js";
import { makeRoadNetwork, Road } from "../src/world/roads.js";
import { TERRAIN_WIDTH, TERRAIN_HEIGHT, TERRAIN_TILE_SPAN } from "../src/config.js";
import { applyGame, captureBaseline, CURRENT_WORLD, LEGACY_WORLD, serializeGame, worldOf } from "../src/systems/SaveGame.js";
import { createTitleScreen } from "../src/ui/TitleScreen.js";
import { createHud } from "../src/ui/hud.js";

const towns = locations => locations.filter(p => !p.region && !p.viewpoint);

test("historic cores project onto the atlas and all original destinations remain addressable", () => {
  assert.equal(towns(legacyPlaces).length,8);
  assert.equal(towns(places).length,44);
  const ids = new Set(places.map(p=>p.id));
  assert.equal(ids.size,places.length);
  for (const old of legacyPlaces) assert.ok(ids.has(old.id));
  for (const {id,lon,lat} of historicalTowns) {
    const place = towns(places).find(p=>p.id===id);
    const [x,y] = tileToGeo(...unproject(place.x,place.y));
    assert.ok(Math.hypot(x-lon,y-lat)<.00001,id);
  }
  for (const [id,lon,lat] of [["london",-.098,51.514],["dunkeld",-3.588,56.565],["llandaff",-3.218,51.495]]) {
    const p = places.find(p=>p.id===id);
    const [x,y] = tileToGeo(...unproject(p.x,p.y));
    assert.ok(Math.hypot(x-lon,y-lat)<.001,id);
  }
});

test("regional routes form one connected graph without duplicate or scenic destinations", () => {
  const links = new Map(towns(places).map(p=>[p.id,new Set()]));
  for (const [a,b] of townLinks) {
    assert.notEqual(a,b);
    assert.ok(links.has(a) && links.has(b));
    assert.ok(!links.get(a).has(b));
    links.get(a).add(b);
    links.get(b).add(a);
  }
  const reached = new Set(["winchester"]);
  for (const id of reached) for (const next of links.get(id)) reached.add(next);
  assert.equal(reached.size,links.size);
  assert.ok(links.get("lincoln").has("york"));
  assert.ok(links.get("llandaff").has("gloucester"));
  assert.ok(links.get("glasgow").has("edinburgh"));
});

test("generated roads share endpoints, avoid a flooded town centre and retain travel times", () => {
  const size = TERRAIN_WIDTH*TERRAIN_HEIGHT;
  const empty = new Uint8Array(size), land = new Uint8Array(size).fill(1);
  const sampleIndex = (u,v) => v*TERRAIN_WIDTH+u;
  const terrain = {sampleIndex,land,channel:empty,biome:empty,flow:empty,elevation:empty,estuary:new Uint8Array(size)};
  const [u,v] = unproject(places[0].x,places[0].y);
  const wet = sampleIndex(Math.floor(u/TERRAIN_TILE_SPAN),Math.floor(v/TERRAIN_TILE_SPAN));
  terrain.estuary[wet]=1;
  const roads = makeRoadNetwork(terrain);
  assert.equal(roads.length,townLinks.length);
  const ends = new Map();
  for (const road of roads) {
    assert.ok(road.hours>0 && Number.isFinite(road.hours));
    for (const [id,p] of [[road.from,road.points[0]],[road.to,road.points.at(-1)]]) {
      if (ends.has(id)) assert.deepEqual(ends.get(id),p);
      ends.set(id,p);
    }
    for (const point of road.points) {
      const [x,y] = unproject(...point);
      assert.notEqual(sampleIndex(Math.floor(x/TERRAIN_TILE_SPAN),Math.floor(y/TERRAIN_TILE_SPAN)),wet);
    }
  }
  assert.equal(ends.size,historicalTowns.length);
  assert.ok(tileToGeo(...unproject(...ends.get("dumbarton")))[1] >= 55.937);
});

test("legacy saves keep the original generated map across resaves and cannot remove new sites", () => {
  const scene = {buildings:{buildings:[]},fields:{fields:[]},roadManager:{sections:new Set(),placedRoads:[]},
    population:{villages:[]},calendar:{},camera:{}};
  const current = captureBaseline(scene);
  assert.equal(worldOf({version:1}),LEGACY_WORLD);
  assert.equal(worldOf(serializeGame({...scene,baseline:current})),CURRENT_WORLD);
  const baseline = captureBaseline(scene, LEGACY_WORLD);
  const data = serializeGame({...scene,baseline});
  assert.equal(worldOf(data),LEGACY_WORLD);
  assert.throws(()=>applyGame(data,{...scene,baseline:current}),/different regional map/);
});

function fakePage(t) {
  class Element extends EventTarget {
    dataset = {};
    children = [];
    focus() {}
    querySelector() {return null;}
    setAttribute(name,value) { this[name]=value; }
    append(...items) { this.children.push(...items); }
    replaceChildren(...items) { this.children = items; }
  }
  const nodes = {}, el = id => nodes[id] ??= new Element();
  globalThis.document = Object.assign(new EventTarget(),{createElement:()=>new Element(),getElementById:el,querySelectorAll:()=>[]});
  globalThis.window = new EventTarget();
  t.after(()=>{delete globalThis.document;delete globalThis.window;});
  return el;
}

test("older games can be selected before generating the map and new games start fresh", async t => {
  const storage = Object.getOwnPropertyDescriptor(globalThis,"localStorage");
  const entries = [{id:"one",savedAt:"2026-01-02",data:{version:1}},
    {id:"two",savedAt:"2026-01-01",data:{version:1,world:CURRENT_WORLD}}];
  Object.defineProperty(globalThis,"localStorage",{configurable:true,value:{getItem:()=>JSON.stringify(entries)}});
  t.after(()=>{
    if (storage) Object.defineProperty(globalThis,"localStorage",storage);
    else delete globalThis.localStorage;
  });
  for (const index of [0,1,null]) {
    const el = fakePage(t);
    const choice = createTitleScreen().chooseWorld();
    if (index === null) el("title-new").dispatchEvent(new Event("click"));
    else {
      el("title-load").dispatchEvent(new Event("click"));
      const row = el("title-save-list").children[index];
      assert.match(row.children[0].children[1].textContent,index ? /Expanded map/ : /Original map/);
      row.children[1].dispatchEvent(new Event("click"));
    }
    assert.deepEqual(await choice,index === null ? null : entries[index]);
    assert.ok(el("title-actions").hidden && el("title-saves").hidden);
  }
});

test("the directory filters by district and road destinations jump to generated junctions", t => {
  const el = fakePage(t);
  let target;
  const camera = {settlementZoom:2,flyTo:(...args)=>target=args};
  const hud = createHud(camera,[{from:"london",to:"rochester",hours:12,surface:Road.GRAVEL}],[],[["Rochester",[55,77]]]);
  el("place-search").value = "Gwynedd";
  el("place-search").dispatchEvent(new Event("input"));
  assert.deepEqual(el("places").children.filter(b=>!b.hidden).map(b=>b.dataset.place),["bangor"]);
  assert.ok(hud.focusPlace("london"));
  el("road-times").children[0].children[0].dispatchEvent(new Event("click"));
  assert.deepEqual(target,[...project(55,77),2]);
  assert.equal(el("road-links-title").textContent,"Roads from Rochester");
});
