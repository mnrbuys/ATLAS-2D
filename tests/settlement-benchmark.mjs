// Run the same fixture with each revision. Timings are CPU microbenchmarks.
import {Village} from "../src/systems/Villagers.js";
import {BuildingManager} from "../src/systems/BuildingManager.js";
import {supplyWorkshops} from "../src/systems/Haulage.js";

function run() {
  const manager = new BuildingManager(null, {});
  const sites = manager.buildings = Array.from({length: 1000}, (_, id) => ({
    id, type:"tavern", u0:id, u1:id+.5, v0:0, v1:.5, activeDays:0,
    inventory:{input:{},output:{}}
  }));
  const village = new Village("Test", sites, 101);
  for (let i=0; i<1000; i++) village.person("Male", 25, String(i), null);
  village.refresh();
  const start=performance.now();
  village.fillJobs();
  const assigned=performance.now();
  let hits=0;
  for (let i=0; i<50000; i++) if(manager.buildingAt(i%1000+.25,.25)) hits++;
  const lookedUp=performance.now();
  let workers=0;
  for (let i=0; i<50; i++) for (const site of sites) workers+=village.workers(site).length;
  const grouped=performance.now();
  const defs={tavern:{stocks:{Ale:1},capacity:20}};
  const path=()=>{throw Error("No available suppliers");};
  for(let i=0;i<10;i++) supplyWorkshops({villages:[village]},path,i,i+1,defs);
  if (hits!==50000 || workers!==50000) throw Error("Incorrect lookup results");
  return [assigned-start,lookedUp-assigned,grouped-lookedUp,performance.now()-grouped];
}
run();
const trials=Array.from({length:5},run);
const median=i=>trials.map(t=>t[i]).sort((a,b)=>a-b)[2].toFixed(2);
console.log({node:process.version,assignMs:median(0),buildingMs:median(1),workersMs:median(2),emptySupplyMs:median(3)});
