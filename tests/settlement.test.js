import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {createVillagerRenderer} from "../src/render/villagers.js";
import {Village,Villagers} from "../src/systems/Villagers.js";
import {BuildingManager} from "../src/systems/BuildingManager.js";
import {route, routeSteps, makeFootpaths} from "../src/systems/Footpaths.js";
import {supplyWorkshops} from "../src/systems/Haulage.js";

const site=(id,type="tavern")=>({id,type,rotation:0,u0:id,v0:1,u1:id+.5,v1:1.5,
  activeDays:0, inventory:{input:{},output:{}}});

test("spatial lookup preserves polygon edges, insertion order and demolition",()=>{
  const manager=new BuildingManager(null,{});
  const a={...site(1),poly:[[1,1],[1.5,1],[1,1.5]]}, b=site(1);
  manager.buildings=[a];
  assert.equal(manager.buildingAt(1.4,1.4),null);
  manager.buildings.push(b);
  assert.equal(manager.buildingAt(1.4,1.4),b);
  assert.equal(manager.buildingAt(1.1,1.1),a);
  assert.equal(manager.buildingAt(1.5,1.1),null);
  manager.demolish(a);
  assert.equal(manager.buildingAt(1.1,1.1),b);
});

test("staffing preserves resident order, capacity and independent membership snapshots",()=>{
  const farm=site(1,"small-farmhouse"), school=site(2,"school"), house=site(3,"hovel-2x2");
  const v=new Village("Test",[farm,school,house],2);
  const [a,b,c,kid]=[30,22,24,8].map((age,i)=>v.person("Male",age,String(i),null));
  v.refresh();
  assert.deepEqual(v.occupants(house),[a,b]);
  v.fillJobs();
  assert.deepEqual(v.workers(farm),[a,b]);
  v.workers(farm).pop();
  assert.equal(v.workers(farm).length,2);
  assert.equal(v.assign(c,farm),false);
  assert.equal(v.assign(kid,school),true);
  assert.deepEqual(v.pupils(school),[kid]);
  v.assign(a,null);
  assert.deepEqual(v.workers(farm),[b]);
  v.remove(b,"Left");
  assert.deepEqual(v.workers(farm),[]);
  v.sites.splice(1,1);
  v.refresh();
  assert.deepEqual(v.pupils(school),[]);
});

test("sliced pathfinding matches synchronous search including diagonal obstacles",()=>{
  const cost=(x,y)=>x===12&&y<18&&y>-18?0:1;
  const search=routeSteps([0,0],[27,0],cost);
  let step=search.next();
  assert.equal(step.done,false);
  while(!step.done)step=search.next();
  assert.ok(step.value.length>27);
  assert.deepEqual(step.value,route([0,0],[27,0],cost));
  assert.deepEqual(route([0,0],[1,1],(x,y)=>Number(x===y)),[]);
});

test("roads invalidate reverse routes and suspended searches",()=>{
  const buildings=Object.assign(new EventTarget(),{buildingAt:()=>null});
  const roads=Object.assign(new EventTarget(),{sections:[]});
  const paths=makeFootpaths(buildings,roads,{}, {distance:()=>10},()=>true);
  const a=site(1), b=site(3);
  const first=paths(a,b);
  assert.ok(first.length);
  assert.equal(paths(a,b),first);
  assert.deepEqual(paths(b,a),[...first].reverse());
  const job=paths.incremental(a,site(18));
  assert.equal(job.next().done,false);
  roads.dispatchEvent(new Event("roadplaced"));
  let result=job.next();
  while(!result.done)result=job.next();
  assert.deepEqual(result.value,[]);
  assert.notEqual(paths(a,b),first);
});

test("two consumers competing for the last barrel cannot duplicate stock",()=>{
  const a=site(1), b=site(2), store=site(3,"storehouse");
  store.inventory.output.Ale=1;
  const v=new Village("Test",[a,b,store],1);
  v.person("Female",22,"A",null);
  v.person("Male",23,"B",null);
  v.fillJobs([a,b]);
  const path=Object.assign(()=>[[0,0],[1,0]],{speedAt:()=>1,revision:0});
  const defs={tavern:{stocks:{Ale:1},capacity:10},storehouse:{role:"Storage",capacity:10}};
  supplyWorkshops({villages:[v]},path,0,1,defs);
  assert.equal(store.inventory.output.Ale,0);
  assert.equal(a.inventory.input.Ale,1);
  assert.equal(b.inventory.input.Ale,undefined);
  assert.equal(v.workers(b)[0].farmTask,undefined);
});

test("decorative routes resume on a stationary camera and cancel when zoomed out",()=>{
  let starts=0;
  const path=Object.assign(()=>[[0,0],[1,1]],{
    revision:0,speedAt:()=>1,
    *incremental(){starts++;yield;return [[0,0],[1,1]];}
  });
  const pixi={Sprite:class {
    anchor={set(){}};
    position={set:(x,y)=>{this.x=x;this.y=y;}};
    destroy(){}
  }};
  const renderer=createVillagerRenderer(pixi,{addChild:s=>s},path);
  const town={npc:true,u:0,v:0,seed:11,sites:Array.from({length:16},(_,i)=>site(i))};
  const population={villages:[],npcTowns:[town]};
  const camera={x:0,y:0,zoom:2,width:800,height:600,bounds:()=>[500,500,1300,1100]};
  renderer.update(population,camera,0,true);
  assert.equal(starts,6);
  assert.equal(renderer.planning,true);
  for(let i=0;i<10&&renderer.planning;i++)renderer.update(population,camera,0,false);
  assert.equal(renderer.planning,false);
  assert.equal(starts,16);
  renderer.clear();
  renderer.update(population,camera,0,true);
  renderer.update(population,{...camera,zoom:.1},0,true);
  assert.equal(renderer.planning,false);
});

test("accelerated settlement snapshots match Step 4 across 90 days",()=>{
  const manager=new BuildingManager(null,{});
  const pop=new Villagers(manager,[]);
  const sites=manager.buildings=Array.from({length:64},(_,id)=>({
    id,type:id<30?"hovel-2x2":id<37?"tavern":id<40?"school":"small-farmhouse",
    u0:id,u1:id+.5,v0:0,v1:.5,activeDays:0,
    inventory:{input:{Ale:2},output:{Bread:id%4,Firewood:id%5}}
  }));
  const v=new Village("Test",sites,101);
  pop.villages.push(v);
  for(let i=0;i<60;i++)v.person(i%2?"Male":"Female",i%6===0?10:32,String(i),null);
  v.refresh();
  v.fillJobs();
  for(const kid of v.residents.filter(p=>p.age===10))v.assign(kid,sites[37]);
  // Captured by running this same fixture against d196b6b.
  const snapshots=createHash("sha256");
  for(const tick of [0.5,1,7.25,29,30,42,59,60,90]){
    pop.advance(tick);
    snapshots.update(JSON.stringify({
      tick,food:v.food,ale:v.ale,heat:v.heatReserve,history:v.history,
      people:v.records.map(p=>[p.id,p.status,p.work?.id,p.home?.id,p.morale,p.hunger,p.education,p.practice]),
      sites:sites.map(b=>[b.workerCount,b.workRate,b.activeDays,b.inventory])
    })+"\n");
  }
  assert.equal(snapshots.digest("hex"),"8f14c76c5e1eaf00ed49ba478c5cf87fd188fc5b4b28c082dd142e9002940e29");
});
