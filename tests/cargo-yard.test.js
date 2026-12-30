import test from "node:test";
import assert from "node:assert/strict";
import { cargoLayout } from "../src/render/cargo-yard.js";
import { supplyWorkshops, canSupply } from "../src/systems/Haulage.js";
import { BUILDINGS } from "../src/systems/BuildingManager.js";

test("yard piles reflect both cargo type and fill level without changing for every unit",()=>{
  assert.equal(cargoLayout({Logs:0},80,false),"");
  assert.equal(cargoLayout({Logs:1},80,false),"L");
  assert.equal(cargoLayout({Planks:10},80,false),cargoLayout({Planks:11},80,false));
  assert.equal(cargoLayout({Planks:80},80,false),"P".repeat(12));
  assert.equal(cargoLayout({Ale:2,Tools:2,Logs:2,Planks:2,Salt:2},240,true),"BCLPS");
  assert.equal(cargoLayout({Barley:120,Logs:120},240,true),"L".repeat(12)+"S".repeat(12));
});

test("dockworkers collect actual goods and leave them available to workshops",()=>{
  const warehouse={type:"harbour-warehouse",inventory:{input:{},output:{}},collectItem:"Logs"};
  const camp={type:"logging-camp",inventory:{input:{},output:{Logs:12}}};
  const worker={};
  const village={sites:[camp,warehouse],workers:site=>site===warehouse?[worker]:[]};
  supplyWorkshops({villages:[village]},()=>[[0,0],[1,0]],0,1,BUILDINGS);
  assert.equal(warehouse.inventory.output.Logs,6);
  assert.equal(camp.inventory.output.Logs,6);
  assert.ok(canSupply(warehouse,"Logs",BUILDINGS));
});
