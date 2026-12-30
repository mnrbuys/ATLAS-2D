import test from "node:test";
import assert from "node:assert/strict";
import { BuildingManager, BUILDINGS, productionStatus } from "../src/systems/BuildingManager.js";
import { QUAY, vesselsFor } from "../src/systems/harbour.js";
import { makeWaterProbe } from "../src/world/navigable-water.js";
import { exportStock, quote, sail, unload } from "../src/systems/Shipping.js";
import { Village } from "../src/systems/Villagers.js";
import { Calendar } from "../src/systems/Calendar.js";
import { serializeGame, applyGame } from "../src/systems/SaveGame.js";
import { createShippingPanel } from "../src/ui/ShippingPanel.js";
import { boatModel, heave } from "../src/render/boat-art.js";
import { makeBoatLayer, track } from "../src/render/trading-boats.js";

function port(tier = 3, pending = false) {
  const terrain = {index:()=>0, land:[1], estuary:[0], channel:[2], biomeAt:()=>0};
  const river = {sampleSurface(x,y,out) {
    Object.assign(out, {edge:y/32-x/64 < 10 ? 1 : -1, channel:true, reachIndex:7});
  }};
  // The water ribbon can overlap a different terrain cell from its source.
  const reach = {i:7, tier, points:[{x:0,y:320},{x:4,y:320}],
    below:{i:6,tier:3,points:[{x:4,y:320},{x:4,y:332}]}};
  const probe = makeWaterProbe(terrain, river, tier ? [{name:"Trent",reaches:[reach]}] : []);
  const manager = new BuildingManager(terrain, {fields:[]});
  manager.buildings = [];
  manager.setWaterProbe(probe);
  manager.setObstacles(()=>"That area reaches coastal water.");
  const decks = [10,11,12].map(i => pending && i===12 ? manager.place(QUAY,i/8,79/8) : manager.create(QUAY,i/8,79/8));
  const stock = {Logs:100};
  const store = {type:"storehouse", id:4, u0:1,v0:1,u1:2,v1:2, inventory:{input:{},output:stock}};
  const village = new Village("Hill", [...decks, store], 10);
  manager.fieldManager.population = {villages:[village], forSite:()=>village};
  return {manager,village,stock,store,berth:manager.berths[0],probe,decks};
}
const order = {kind:"river-boat", destination:"local", sell:"Logs", buy:"Barley", quantity:8};
const overseas = {...order, kind:"merchant-ship", destination:"normandy", buy:"Salt", quantity:80};

test("the surveyed ribbon caps both legs of all three hulls and gates sea markets",()=>{
  for (const tier of [1,2,3]) {
    const {village,berth} = port(tier);
    assert.equal(berth.depth,tier);
    assert.equal(berth.passage,"Trent");
    for (const [i,kind] of vesselsFor(3).entries()) {
      const quantity = [8,30,80][i];
      assert.equal(!!quote(village,berth,{...order,kind,quantity}),i<tier);
      assert.equal(quote(village,berth,{...order,kind,quantity:quantity+1}),null);
      assert.equal(!!quote(village,berth,{...overseas,kind,quantity}),tier===3 && i===2);
    }
  }
  const {stock,village,berth} = port();
  stock.Wool = 8;
  assert.equal(quote(village,berth,{...order,sell:"Wool"}),null);
  assert.equal(quote(village,berth,{...order,sell:"Wool",quantity:4}).received,8);
});

test("uncharted channels and incomplete decks cannot launch",()=>{
  for (const p of [port(0),port(3,true)]) {
    assert.equal(sail(p.village,p.berth,order,0),false);
    assert.equal(p.stock.Logs,100);
  }
  const {manager,decks} = port(3,true);
  manager.applyWork(decks[2],50);
  assert.equal(manager.berths[0].ready,true);
});

test("reserved goods, concurrent departures and partial unloading after demolition",()=>{
  const {village,store,stock,berth} = port();
  village.residents.push({farmTask:{haul:true,source:store,item:"Logs",want:22}});
  assert.equal(exportStock(village).Logs,78);
  assert.equal(sail(village,berth,overseas,0),false);
  assert.ok(sail(village,berth,order,0));
  assert.equal(sail(village,berth,order,0),false);
  assert.equal(stock.Logs,92);
  village.sites = [store];
  stock.Bread = 26;
  unload(village,5,BUILDINGS);
  assert.equal(stock.Barley,undefined);
  unload(village,6,BUILDINGS);
  assert.equal(stock.Barley,2);
  assert.equal(village.voyages[0].aboard,6);
  stock.Bread -= 10;
  unload(village,7,BUILDINGS);
  unload(village,8,BUILDINGS);
  assert.equal(stock.Barley,8);
  assert.deepEqual(village.voyages,[]);
});

test("a knarr saved at sea lands exactly once after loading",()=>{
  const {village,berth} = port();
  assert.ok(sail(village,berth,overseas,0));
  const baseline = {buildings:[],fields:[],sections:[],roads:new Set()};
  const data = JSON.parse(JSON.stringify(serializeGame({
    buildings:{buildings:village.sites}, fields:{fields:[]}, population:{villages:[village]},
    roadManager:{placedRoads:[]}, calendar:new Calendar({day:12}), camera:{}, baseline,
  })));
  const target = port(), buildings = target.manager, population = buildings.fieldManager.population;
  const sites = target.village.sites.slice();
  buildings.create = () => sites.shift();
  assert.deepEqual(applyGame(data,{buildings,fields:{select(){}},population,calendar:new Calendar(),baseline}),[]);
  const loaded = population.villages[0], stock = loaded.sites.at(-1).inventory.output;
  assert.equal(target.berth.occupant,"merchant-ship");
  assert.equal(stock.Logs,20);
  buildings.advance(17);
  assert.equal(stock.Salt,undefined);
  buildings.advance(18);
  buildings.advance(40);
  assert.equal(stock.Salt,80);
  assert.equal(target.berth.occupant,null);
  assert.equal(loaded.voyages.length,0);
});

test("voyages follow the main stem and interpolate by distance",()=>{
  const {probe} = port();
  const path = probe.course([10,10]);
  assert.deepEqual(path.at(-1),[4,332]);
  const locate = track(path);
  assert.deepEqual(locate(.5),[4,324,Math.PI/2]);
  assert.deepEqual(locate(1).slice(0,2),[4,332]);
});

test("harbour inspector restricts foreign destinations and dispatches the displayed quote",t=>{
  class Element extends EventTarget {
    dataset = {};
    replaceChildren(...rows) { this.rows = rows; this.value = rows[0]?.value; }
  }
  globalThis.Option = class { constructor(label,value) { Object.assign(this,{label,value}); } };
  t.after(()=>delete globalThis.Option);
  const elements = {}, el = key => elements[key] ??= new Element();
  const {manager,stock,decks} = port();
  manager.select(decks[0]);
  const update = createShippingPanel(el,manager,manager.fieldManager.population);
  update(decks[0]);
  assert.equal(el("market").rows.length,4);
  el("boat").value = "river-boat";
  el("charter").dispatchEvent(new Event("input"));
  assert.equal(el("market").rows.length,1);
  assert.equal(el("quote").textContent,"8 Logs → 8 Wheat Grain");
  el("sail").dispatchEvent(new Event("click"));
  assert.equal(stock.Logs,92);
  assert.match(el("fleet").textContent,/Outbound/);
  assert.ok(el("charter").hidden);
  assert.match(el("fleet").textContent,/8 Logs aboard → 8 Wheat Grain/);
  manager.advance(6);
  update(decks[0]);
  el("boat").value = "merchant-ship";
  el("charter").dispatchEvent(new Event("input"));
  el("market").value = "normandy";
  el("charter").dispatchEvent(new Event("input"));
  el("buy").value = "Salt";
  el("charter").dispatchEvent(new Event("input"));
  el("sail").dispatchEvent(new Event("click"));
  manager.advance(13);
  update(decks[0]);
  assert.match(el("fleet").textContent,/Outbound at sea.*\n80 Logs aboard → 80 Salt/);
  manager.advance(17);
  update(decks[0]);
  assert.match(el("fleet").textContent,/Returning at sea.*\n80 Salt aboard/);
  manager.advance(23);
  update(decks[0]);
  assert.doesNotMatch(el("fleet").textContent,/at sea/);
  manager.advance(24);
  update(decks[0]);
  assert.match(el("fleet").textContent,/Last delivery · 80 Salt from Normandy/);
});

function boatContext(methods={}) {
  return new Proxy({createRadialGradient:()=>({addColorStop(){}}), ...methods},
    {get:(obj,k)=>obj[k] ?? (()=>{})});
}

test("a sea crossing leaves the map and reappears on the return approach", t => {
  const {village,berth,probe} = port();
  assert.ok(sail(village,berth,overseas,0));
  const canvases = new Set();
  const context = boatContext();
  globalThis.document = {createElement:()=>({
    style:{}, setAttribute(){}, getContext:()=>context, remove(){canvases.delete(this);}
  })};
  t.after(()=>delete globalThis.document);
  const layer = makeBoatLayer({append:c=>canvases.add(c)},probe);
  const camera = {zoom:4,width:800,height:600,screenAt:(x,y)=>[400+x,150+y]};
  for (const [day,count] of [[0,1],[1,1],[7,0],[16,1]]) {
    layer([village],camera,day);
    assert.equal(canvases.size,count);
  }
  unload(village,18,BUILDINGS);
  layer([village],camera,18);
  assert.equal(canvases.size,0);
});

test("coastal depths and charted lake outlets constrain the approach",()=>{
  const terrain = {index:()=>5,estuary:[]};
  const water = {channel:false, fresh:false, edge:-100};
  const reach = {i:6,tier:3,points:[{x:4,y:0},{x:8,y:0}]};
  const lake = {cells:new Map([[5,{i:5,tier:1,exit:6,river:"Test"}],[6,{i:6,tier:3,river:"Test"}]])};
  const probe = makeWaterProbe(terrain,{sampleSurface:(x,y,s)=>Object.assign(s,water)},[{name:"Test",reaches:[reach],lakes:[lake]}]);
  assert.equal(probe(0,0),3);
  assert.equal(probe.passage(0,0),"Coast");
  water.edge=-1;
  assert.equal(probe(0,0),1);
  water.fresh=true;
  assert.equal(probe(0,0),1);
  assert.equal(probe.passage(0,0),"Test");
  assert.deepEqual(probe.course([0,0]).at(-1),[8,0]);
});

test("returning cargo releases the amber berth marker only after the last unit lands",()=>{
  const {manager, village, berth, decks, stock} = port();
  let changes = 0;
  manager.addEventListener("appearancechange",()=>changes++);
  assert.ok(sail(village,berth,order,0));
  assert.match(productionStatus(decks[0]),/berths in use/);
  stock.Bread = 25;
  manager.advance(6);
  assert.equal(changes,0);
  assert.equal(berth.occupant,order.kind);
  assert.equal(stock.Barley,3);
  stock.Bread -= 5;
  manager.advance(7);
  manager.advance(8);
  assert.equal(changes,1);
  assert.equal(berth.occupant,null);
  assert.match(productionStatus(decks[0]),/1 berth ready/);
});

test("a waiting ship lies parallel to the jetty without a wake or a raised sail", t=>{
  const {village,berth,probe} = port();
  assert.ok(sail(village,berth,overseas,0));
  const wakes=[], bows=[], paints=[];
  const context = boatContext({
    moveTo(x,y){bows.push([x,y]);},
    quadraticCurveTo(){wakes.push(true);},
    fill(){paints.push(this.fillStyle);}
  });
  globalThis.document = {createElement:()=>({
    style:{}, setAttribute(){}, getContext:()=>context, remove(){}
  })};
  t.after(()=>delete globalThis.document);
  const draw = makeBoatLayer({append(){}},probe);
  const camera = {zoom:4,width:800,height:600,screenAt:()=>[400,200]};
  draw([village],camera,17.9);
  assert.ok(wakes.length);
  assert.ok(paints.includes("#e4d2aa"));
  wakes.length=bows.length=paints.length=0;
  draw([village],camera,18);
  assert.equal(wakes.length,0);
  assert.ok(!paints.includes("#e4d2aa"));
  // The shared shadow starts at the stern. Undo its fixed expansion and
  // contact offset to check alignment with the projected berth.
  const [x,y] = bows[0];
  assert.ok(Math.abs((y-.26)/1.07/(x/1.06)-.5)<1e-8);
});

test("hulls grow with capacity and foreshorten on the water plane",()=>{
  const lengths=[0,1,2,3].map(tier=>2*boatModel(tier,0).half);
  assert.ok(lengths[1]>12 && lengths[2]>17 && lengths[3]>22);
  assert.ok(lengths[0]<lengths[1]);
  const north=boatModel(3,-Math.PI/2);
  assert.equal(north.point(north.half,0)[1],-lengths[3]/4);
  assert.ok(Math.abs(heave(1,.1,true)-heave(3,.1,true))>.3);
});

test("moored heave moves only the cached hull, respects reduced motion and follows building LOD",t=>{
  const {village,berth,probe}=port();
  sail(village,berth,overseas,0);
  let canvas, gradients=0;
  const layers=[];
  const context=boatContext({
    createRadialGradient(){gradients++;return {addColorStop(){}};},
    drawImage(source,x,y){layers.push({source,y});}
  });
  globalThis.document={createElement:()=>({
    style:{},setAttribute(){},getContext:()=>context,remove(){canvas=null;}
  })};
  t.after(()=>delete globalThis.document);
  const draw=makeBoatLayer({append:c=>canvas=c},probe);
  const camera={zoom:4,width:800,height:600,screenAt:()=>[400,200]};
  draw([village],camera,18,0);
  draw([village],camera,18,1);
  assert.deepEqual(layers[0],layers[2]);
  assert.equal(layers[1].source,layers[3].source);
  assert.notEqual(layers[1].y,layers[3].y);
  assert.equal(gradients,1);
  camera.reducedMotion=true;
  draw([village],camera,18,1);
  assert.equal(layers.length,4);
  const high=canvas.width;
  for(const [zoom,ratio] of [[2.41,1],[2.39,.5],[.73,.5],[.71,.25],[.8,.25],[.82,.5],[2.65,.5],[2.66,1]]){
    camera.zoom=zoom;
    draw([village],camera,18,0);
    assert.equal(canvas.width,high*ratio);
  }
  draw([village],camera,18,0,.45);
  assert.equal(canvas.style.opacity,.45);
  draw([village],camera,18,0,0);
  assert.equal(canvas,null);
});

function warehouse(village,u,type="small-harbour-warehouse",stock={}) {
  const site={type,u0:u,v0:9,u1:u+BUILDINGS[type].width/8,v1:9+BUILDINGS[type].height/8,
    inventory:{input:{},output:stock}};
  village.sites.push(site);
  return site;
}

test("a landing loads the nearest warehouse first and overflows imports into other stores",()=>{
  const {village,berth,stock}=port();
  const far=warehouse(village,5,"harbour-warehouse",{Logs:10});
  const near=warehouse(village,1,"small-harbour-warehouse",{Logs:5});
  assert.ok(sail(village,berth,order,0));
  assert.equal(near.inventory.output.Logs,0);
  assert.equal(far.inventory.output.Logs,7);
  assert.equal(stock.Logs,100);
  near.inventory.output.Planks=77;
  far.inventory.output.Tools=231;
  assert.ok(unload(village,6,BUILDINGS));
  assert.equal(near.inventory.output.Barley,3);
  assert.equal(far.inventory.output.Barley,2);
  assert.equal(stock.Barley,3);
});

test("a warehouse charter respects reservations, ownership and construction and keeps its destination",()=>{
  const {village,berth,stock}=port();
  const near=warehouse(village,1);
  const site=warehouse(village,4,"harbour-warehouse",{Logs:10});
  const charter={...order,warehouse:site};
  site.construction={};
  assert.equal(sail(village,berth,charter,0),false);
  delete site.construction;
  assert.equal(sail(village,berth,{...order,warehouse:{...site}},0),false);
  village.residents.push({farmTask:{haul:true,source:site,item:"Logs",want:3}});
  assert.equal(sail(village,berth,charter,0),false);
  village.residents.length=0;
  assert.ok(sail(village,berth,charter,0));
  assert.equal(site.inventory.output.Logs,2);
  assert.equal(stock.Logs,100);
  village.voyages=JSON.parse(JSON.stringify(village.voyages));
  assert.ok(unload(village,6,BUILDINGS));
  assert.equal(site.inventory.output.Barley,8);
  assert.equal(near.inventory.output.Barley,undefined);
});

test("the warehouse inspector lists shared berths once and uses only local cargo",t=>{
  class Element extends EventTarget {
    dataset={};
    replaceChildren(...rows){this.rows=rows;this.value=rows[0]?.value;}
  }
  globalThis.Option=class {constructor(label,value){Object.assign(this,{label,value});}};
  t.after(()=>delete globalThis.Option);
  const elements={},el=key=>elements[key]??=new Element();
  const {village,manager,stock}=port();
  const site=warehouse(village,1,"small-harbour-warehouse",{Logs:8});
  manager.buildings.push(site);
  manager.select(site);
  const update=createShippingPanel(el,manager,manager.fieldManager.population);
  update(site);
  assert.equal(el("berth").rows.length,1);
  assert.equal(el("load").max,8);
  el("sail").dispatchEvent(new Event("click"));
  assert.equal(site.inventory.output.Logs,0);
  assert.equal(stock.Logs,100);
  village.sites=village.sites.filter(s=>s!==site);
  assert.ok(unload(village,6,BUILDINGS));
  assert.equal(stock["Wheat Grain"],8);
});

test("a warehouse shipment and its collection setting survive a save at sea",()=>{
  const {village,berth}=port();
  const site=warehouse(village,6,"harbour-warehouse",{Logs:120});
  site.collectItem="Logs";
  assert.ok(sail(village,berth,{...overseas,warehouse:site},0));
  const baseline={buildings:[],fields:[],sections:[],roads:new Set()};
  const data=JSON.parse(JSON.stringify(serializeGame({
    buildings:{buildings:village.sites},fields:{fields:[]},population:{villages:[village]},
    roadManager:{placedRoads:[]},calendar:new Calendar({day:12}),camera:{},baseline
  })));
  const target=port(),buildings=target.manager,population=buildings.fieldManager.population;
  const sites=target.village.sites.slice();
  const create=buildings.create.bind(buildings);
  buildings.setObstacles(()=>"");
  buildings.create=(...args)=>sites.shift()??create(...args);
  assert.deepEqual(applyGame(data,{buildings,fields:{select(){}},population,calendar:new Calendar(),baseline}),[]);
  const loaded=population.villages[0].sites.at(-1);
  assert.equal(loaded.collectItem,"Logs");
  assert.equal(loaded.inventory.output.Logs,40);
  buildings.advance(18);
  buildings.advance(20);
  assert.equal(loaded.inventory.output.Salt,80);
  assert.equal(target.stock.Salt,undefined);
});
