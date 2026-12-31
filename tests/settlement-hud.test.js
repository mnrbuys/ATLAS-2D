import test from "node:test";
import assert from "node:assert/strict";
import { town, world, run } from "./settlement-fixture.js";
import { BUILDINGS } from "../src/systems/BuildingManager.js";
import { buildingDescription } from "../src/ui/BuildingGuide.js";
import { warnings, inventoryRows, createSettlementHud } from "../src/ui/SettlementHud.js";

test("every construction option has a functional description",()=>{
  for(const e of Object.values(BUILDINGS)){
    if(e.appearance==="pasture")continue;
    const text=buildingDescription(e);
    assert.ok(text && text!==e.role && !text.includes("undefined"),e.id);
  }
  assert.match(buildingDescription(BUILDINGS.weaver),/wool or flax/);
  assert.match(buildingDescription(BUILDINGS.cathedral),/120/);
});

test("the stock ledger splits workplace inputs from stored goods and reserves loads only once",()=>{
  const {village,buildings,store}=town();
  const shop=buildings.create("weaver",6,4);
  shop.inventory.input.Flax=3;
  store.inventory.output.Flax=10;
  village.residents[0].farmTask={haul:true,site:shop,item:"Flax",source:store,load:2,want:4};
  assert.deepEqual(inventoryRows(village).find(row=>row.item==="Flax"),
    {item:"Flax",stock:10,input:3,reserved:2});
  assert.equal(store.inventory.output.Flax,10);
});

test("food coverage, hunger, starvation and recovery follow the village simulation",()=>{
  const game=world();
  const v=game.population.found("Hazelwick",{u0:4,v0:4,u1:4.5,v1:4.5});
  v.portions=7*v.residents.length;
  assert.deepEqual(warnings(v),[]);
  run(game,1);
  assert.match(warnings(v)[0],/Low food/);
  run(game,7);
  assert.match(warnings(v)[0],/Starvation risk/);
  v.portions=100;
  run(game,1);
  assert.deepEqual(warnings(v),[]);
  v.portions=0;
  run(game,21);
  assert.ok(v.history.some(message=>message.includes("starvation")));
  assert.equal(v.residents.length,0);
  assert.deepEqual(warnings(v),[]);
});

test("opening notifications clears unread events but keeps active warnings",()=>{
  class Element extends EventTarget {
    children=[];
    classList={toggle(){}};
    append(...children){this.children.push(...children);}
    replaceChildren(...children){this.children=children;}
    setAttribute(key,value){this[key]=value;}
    get rows(){return this.children;}
    insertRow(){const row=new Element();this.append(row);return row;}
    click(){this.dispatchEvent(new Event("click"));}
  }
  const nodes=new Map();
  const el=id=>{
    if(!nodes.has(id))nodes.set(id,new Element());
    return nodes.get(id);
  };
  globalThis.document=Object.assign(new EventTarget(),{getElementById:el,createElement:()=>new Element()});
  globalThis.window=new EventTarget();
  const {village}=town(),hud=createSettlementHud();
  hud.update(village);
  el("event-toggle").click();
  assert.ok(el("event-badge").hidden);
  el("resource-toggle").click();
  assert.equal(el("report-title").textContent,"Resources");
  assert.ok(el("report-body").children[1].rows.length>1);
  village.arrive(1);
  hud.update(village);
  assert.equal(el("event-badge").textContent,"1");
  village.portions=0;
  for(const site of village.sites)site.inventory.output={};
  hud.update(village);
  assert.equal(el("event-badge").textContent,"2");
  el("event-toggle").click();
  assert.equal(el("event-badge").textContent,"1");
  assert.ok(el("report-body").children.some(p=>p.textContent.includes("arrived")));
});
