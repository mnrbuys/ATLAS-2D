import test from "node:test";
import assert from "node:assert/strict";
import { BUILDINGS, buildingFootprint, entranceEdge } from "../src/systems/BuildingManager.js";
import { waitingReason } from "../src/systems/Construction.js";
import { serializeGame, applyGame } from "../src/systems/SaveGame.js";
import { world, town, run, reload } from "./settlement-fixture.js";

test("the stone church fits the timber site at every heading and the cathedral requires its own plot",()=>{
  const timber=BUILDINGS["timber-church"],stone=BUILDINGS["stone-church"],cathedral=BUILDINGS.cathedral;
  assert.equal(timber.upgradeTo,stone.id);
  assert.ok(!stone.upgradeTo);
  assert.ok(cathedral.width>stone.width && cathedral.height>stone.height);
  assert.deepEqual([timber,stone,cathedral].map(b=>b.worshipCapacity),[24,48,120]);
  for(const diagonal of [false,true])for(let rotation=0;rotation<4;rotation++){
    const rect=type=>buildingFootprint(type,10,12,rotation,diagonal);
    assert.deepEqual(rect(timber.id),rect(stone.id));
    for(const {id,seats} of [timber,stone,cathedral]){
      assert.equal(seats,0);
      assert.equal(entranceEdge({...rect(id),rotation,type:id}),rotation);
    }
  }
});

test("each worshipper has one place, with overflow and morale recalculated on demolition",()=>{
  const {buildings,village}=town();
  const timber=buildings.create("timber-church",4,5);
  for(let i=0;i<194;i++)village.person("Male",24,"Baker",null);
  village.refresh();
  assert.equal(village.congregation(timber).length,24);
  const outside=village.residents[24],morale=outside.morale;
  assert.equal(outside.service,false);
  const stone=buildings.create("stone-church",6,5);
  assert.equal(village.congregation(stone).length,48);
  assert.equal(outside.morale,morale+15);
  const cathedral=buildings.create("cathedral",4,7);
  assert.equal(village.congregation(cathedral).length,120);
  assert.equal(village.residents.filter(p=>p.service).length,192);
  assert.equal(outside.morale,morale+15);
  buildings.demolish(timber);
  assert.equal(village.residents.filter(p=>p.service).length,168);
  assert.ok(village.residents.every(p=>p.church!==timber));
  buildings.demolish(stone);
  buildings.demolish(cathedral);
  assert.equal(outside.morale,morale);
  assert.ok(village.residents.every(p=>!p.service));
});

test("local churches are preferred, and a timber renovation keeps its staff, service and identity",()=>{
  const game=town(),{buildings,village,stock,population}=game;
  const far=buildings.create("stone-church",7,5);
  const church=buildings.create("timber-church",4,5,1,undefined,true);
  assert.ok(village.residents.every(p=>p.church===church));
  buildings.demolish(far);
  const clerk=village.person("Female",23,"Wood",null);
  assert.ok(village.assign(clerk,church));
  village.refresh();
  const shape=church.poly,id=church.id;
  assert.ok(buildings.startUpgrade(church));
  assert.equal(buildings.startUpgrade(church),false);
  run(game,1);
  assert.match(waitingReason(population,church),/Cut Stone/);
  assert.ok(buildings.cancelUpgrade(church));
  assert.equal(stock["Wooden Shingles"],20);
  stock["Cut Stone"]=10;
  assert.ok(buildings.startUpgrade(church));
  run(game,7);
  assert.ok(church.completion>0 && church.completion<100);
  assert.equal(church.type,"timber-church");
  assert.equal(buildings.cancelUpgrade(church),false);
  assert.ok(village.residents.every(p=>p.church===church));
  const copy=reload(game);
  const saved=copy.buildings.buildings.find(b=>b.upgrade);
  assert.equal(saved.upgrade.materials,null);
  run(copy,18);
  assert.equal(saved.type,"stone-church");
  const parish=copy.population.forSite(saved);
  assert.equal(parish.workers(saved)[0].id,clerk.id);
  assert.equal(parish.congregation(saved).length,parish.residents.length);
  assert.deepEqual(parish.sites.find(b=>b.type==="storehouse").inventory.output,
    {Planks:20,"Wooden Shingles":14,"Cut Stone":0});
  run(game,18);
  assert.equal(church.id,id);
  assert.equal(church.poly,shape);
  assert.equal(church.type,"stone-church");
  assert.equal(buildings.startUpgrade(church),false);
});

test("direct stone church and cathedral construction activate on completion and charge only once",()=>{
  for(const type of ["stone-church","cathedral"]){
    const game=town();
    const church=game.buildings.place(type,4,5);
    assert.ok(church);
    assert.equal(game.buildings.startUpgrade(church),false);
    run(game,1);
    assert.equal(church.completion,0);
    assert.equal(game.population.forSite(church),undefined);
    assert.ok(game.village.residents.every(p=>!p.service));
    Object.assign(game.stock,church.construction.materials);
    run(game,7);
    assert.ok(church.completion>0 && church.completion<100);
    const copy=reload(game);
    run(copy,80);
    const site=copy.buildings.buildings.find(b=>b.type===type);
    assert.equal(site.completion,100);
    const v=copy.population.forSite(site);
    assert.ok(v.congregation(site).length);
    const stock=v.sites.find(b=>b.type==="storehouse").inventory.output;
    assert.ok(Object.values(stock).every(amount=>amount===0));
  }
});

test("older saves can finish a stone church started without a material charge",()=>{
  const game=town();
  game.buildings.place("stone-church",4,5);
  const data=JSON.parse(JSON.stringify(serializeGame(game)));
  const pending=data.buildings.find(b=>b.type==="stone-church");
  assert.equal(pending.materialsPaid,false);
  delete pending.materialsPaid;
  const copy=world();
  assert.deepEqual(applyGame(data,copy),[]);
  run(copy,25);
  assert.equal(copy.buildings.projects.size,0);
});
