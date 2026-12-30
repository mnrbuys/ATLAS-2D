import { reservations } from "./ResourceEconomy.js";

// Keep legacy hovel ids stable. Their names predate the current footprints.
const sizes = [
  ["2x2", 3, 3, 2],
  ["2x3", 3, 4, 3],
  ["3x3", 4, 4, 4],
];

export const homes = {};
export const housingCatalog = [];
for (const tier of [1,2]) for (const stone of [false,true]) {
  for (const [legacy,width,height,beds] of sizes) {
    const suffix = stone ? "-stone" : "";
    const cottage = "cottage-"+width+"x"+height+suffix;
    const id = tier===1 ? "hovel-"+legacy+suffix : cottage;
    const name = (stone ? "Stone " : "")+(tier===1 ? "Hovel" : "Cottage");
    homes[id] = {tier, beds:tier===1 ? beds : beds+2, upgradeTo:tier===1 ? cottage : null};
    housingCatalog.push([id,name+" · "+width+" × "+height,"housing",width,height,tier===1?"hovel":"cottage","Housing"]);
  }
}

export function cottageMaterials(type,upgrade=false) {
  const home=homes[type];
  if (home?.tier!==2) return null;
  // Renovations reuse the old frame and foundations.
  return {Planks:home.beds+(upgrade?-1:2), "Wooden Shingles":2*(home.beds-2)};
}

export const materialsText = bill => Object.entries(bill).map(([item,n])=>n+" "+item).join(" · ");

// Plan a complete withdrawal from this settlement's uncommitted output.
// Builders only draw the kit once they have a route to the work site.
export function materialPlan(village,bill) {
  const ledger=reservations(), transfers=[], missing={};
  for (const p of village.residents) if (p.farmTask?.haul) ledger.reserve(p.farmTask);
  for (const [item,amount] of Object.entries(bill)) {
    let left=amount;
    for (const site of village.sites) {
      if (site.construction || site.npcTown || !site.inventory?.output) continue;
      const n=Math.min(left,ledger.free(site,item));
      if (n>0) transfers.push({output:site.inventory.output,item,n});
      left-=n;
      if (!left) break;
    }
    if (left>0) missing[item]=left;
  }
  return {missing:materialsText(missing),transfers};
}
