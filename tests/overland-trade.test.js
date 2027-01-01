import test from "node:test";
import assert from "node:assert/strict";
import { project } from "../src/world/grid.js";
import { Road } from "../src/world/roads.js";
import { Calendar } from "../src/systems/Calendar.js";
import { FieldManager } from "../src/systems/FieldManager.js";
import { Villagers } from "../src/systems/Villagers.js";
import { serializeGame, applyGame } from "../src/systems/SaveGame.js";
import { BUILDINGS, BuildingManager } from "../src/systems/BuildingManager.js";
import { supplyWorkshops } from "../src/systems/Haulage.js";
import { Trade, TRADE_POSTS } from "../src/systems/Trade.js";
import { merchantRoads } from "../src/systems/MerchantRoads.js";

function setup(type="trade-house") {
  const roads=new EventTarget();
  const section=(a,b)=>({road:{surface:Road.GRAVEL},points:[project(...a),project(...b)]});
  const lane=section([4,0],[4,5]);
  roads.sections=new Set([section([0,0],[10,0]),lane,section([4,5],[7,5])]);
  const town={name:"Bath",npc:true,u:0,v:0,sites:[{type:"builders-workshop"},{type:"bakery"}]};
  const post={type,id:42,u0:5.875,u1:6.125,v0:4.625,v1:4.875,inventory:{input:{},output:{}},
    trade:{town:"Bath",orders:{Logs:{mode:"sell",reserve:2},Bread:{mode:"buy"}}}};
  const path=merchantRoads(roads);
  return {roads,lane,town,post,path,trade:new Trade({towns:[town],path})};
}

test("a market worker collects only ordered stock and a road merchant exchanges it on arrival",()=>{
  for(const type of ["trade-house","market-stall"]){
    const {post,trade,path,town}=setup(type);
    assert.equal(TRADE_POSTS[type].capacity,BUILDINGS[type].capacity);
    const store={type:"storehouse",inventory:{input:{},output:{Logs:6,Tools:8}}};
    const worker={},village={sites:[post,store],workers:s=>s===post?[worker]:[]};
    const walk=()=>[[0,0],[1,1]];
    supplyWorkshops({villages:[village]},walk,0,1,BUILDINGS);
    assert.deepEqual(store.inventory.output,{Logs:0,Tools:8});
    trade.update([post],1,1);
    const m=trade.merchants[0];
    assert.equal(m.kind,type==="trade-house"?"cart":"packhorse");
    assert.deepEqual(m.position,[m.speed*1.2,0]);
    assert.deepEqual(post.inventory.output,{Logs:6});
    const copy=new Trade({towns:[town],path});
    copy.restore(JSON.parse(JSON.stringify(trade.serialize())),()=>post);
    copy.update([post],15,14);
    assert.deepEqual(post.inventory.output,{Logs:2,Bread:2});
    assert.equal(copy.merchants[0].stage,"returning");
    copy.update([post],30,15);
    assert.equal(copy.merchants.length,0);
    assert.equal(copy.log.length,1);
    copy.restore(null,()=>post);
    assert.equal(copy.log.length,0);
  }
});

test("a demolished junction cancels delivery and rebuilding opens the route again",()=>{
  const {trade,post,roads,lane,town}=setup();
  post.inventory.output.Logs=8;
  trade.update([post],1,1);
  roads.sections.delete(lane);
  roads.dispatchEvent(new Event("roaddemolished"));
  trade.update([post],2,1);
  assert.equal(trade.merchants[0].stage,"returning");
  assert.equal(trade.route(town,post).length,0);
  assert.equal(trade.log.length,0);
  assert.deepEqual(post.inventory.output,{Logs:8});
  roads.sections.add(lane);
  roads.dispatchEvent(new Event("roadplaced"));
  assert.ok(trade.route(town,post).length);
});

test("changing orders mid-trip cannot exchange goods with the previous partner",()=>{
  const {trade,post}=setup();
  post.inventory.output.Logs=8;
  trade.update([post],1,1);
  post.trade=null;
  trade.update([post],2,1);
  assert.equal(trade.merchants[0].stage,"returning");
  assert.deepEqual(post.inventory.output,{Logs:8});
  assert.equal(trade.log.length,0);
});

test("a full market exchanges only a matching load and demand returns over time",()=>{
  const {trade,post}=setup("market-stall");
  post.inventory.output={Logs:9,Stone:11};
  trade.update([post],1,12);
  assert.deepEqual(post.inventory.output,{Logs:3,Stone:11,Bread:3});
  const bath=trade.markets.get("Bath");
  assert.equal(bath.wants.Logs,2);
  assert.equal(bath.stock.Bread,7);
  trade.update([],61,60);
  assert.equal(bath.wants.Logs,8);
  assert.equal(bath.stock.Bread,10);
});

test("game saves restore orders, visits and history against rebuilt market IDs",()=>{
  function game(){
    const terrain={index:()=>0,elevation:[90],moisture:[.5],coast:[120],biome:[6],land:[true],lake:[],estuary:[],channel:[],biomeAt:()=>6};
    const fields=new FieldManager(terrain), buildings=new BuildingManager(terrain,fields);
    fields.fields=[]; buildings.buildings=[];
    const {town,roads,trade}=setup();
    roads.placedRoads=[];
    const population=new Villagers(buildings,[town]);
    population.trade=trade;
    return {calendar:new Calendar(),buildings,fields,population,roadManager:roads,
      baseline:{buildings:[],fields:[],sections:[],roads:new Set()},camera:{x:0,y:0,zoom:1}};
  }
  const first=game(), trade=first.population.trade;
  first.buildings.demolish(first.buildings.create("market-stall",8,8));
  const post=first.buildings.create("trade-house",5.75,4.25);
  post.trade=setup().post.trade;
  post.inventory.output.Logs=8;
  trade.update([post],1,15);
  assert.equal(trade.merchants[0].stage,"returning");
  const save=JSON.parse(JSON.stringify(serializeGame(first)));
  const second=game();
  assert.deepEqual(applyGame(save,second),[]);
  const rebuilt=second.buildings.buildings[0], restored=second.population.trade;
  assert.notEqual(post.id,rebuilt.id);
  assert.deepEqual(rebuilt.trade,post.trade);
  assert.equal(restored.log[0].post,rebuilt.id);
  assert.equal(restored.merchants[0].post,rebuilt);
  restored.update([rebuilt],20,18);
  assert.deepEqual(rebuilt.inventory.output,{Logs:2,Bread:3});
  assert.equal(restored.merchants.length,0);
});
