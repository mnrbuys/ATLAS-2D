import { reservations } from "./ResourceEconomy.js";

// Keep legacy hovel ids stable. Their names predate the current footprints.
const sizes = [
  ["2x2", 3, 3, 2],
  ["2x3", 3, 4, 3],
  ["3x3", 4, 4, 4],
];

// Winter fuel use is measured in twelfths of one firewood per hearth per day.
export const housingTiers = [
  {tier:1, name:"Hovel", winterHeat:6, buildTime:1},
  {tier:2, name:"Cottage", winterHeat:4, buildTime:1.65, upgradeTime:1},
  {tier:3, name:"Townhouse", winterHeat:3, buildTime:2.4, upgradeTime:1.45},
];
export const homes = {};
export const housingCatalog = [];
for (const level of housingTiers) for (const stone of [false,true]) {
  const {tier,name}=level;
  for (const [legacy,width,height,beds] of sizes) {
    const suffix = stone ? "-stone" : "";
    const ids = ["hovel-"+legacy, "cottage-"+width+"x"+height, "townhouse-"+width+"x"+height];
    const id = ids[tier-1]+suffix;
    const title = (stone ? "Stone " : "")+name;
    homes[id] = {...level, stone, beds:beds+2*(tier-1), upgradeTo:ids[tier] ? ids[tier]+suffix : null};
    housingCatalog.push([id,title+" · "+width+" × "+height,"housing",width,height,name.toLowerCase(),"Housing"]);
  }
}

export function houseMaterials(type,upgrade=false) {
  const home=homes[type];
  if (!home || home.tier===1) return null;
  const {tier,beds,stone}=home;
  if (tier===2) return {Planks:beds+(upgrade?-1:2), "Wooden Shingles":2*(beds-2)};
  // Reuse part of the cottage's frame, shingles and foundations.
  return {
    Planks:beds+(upgrade?0:4),
    "Wooden Shingles":2*(beds-2)-(upgrade?2:0),
    "Cut Stone":2*(beds-4)+(stone?2:0)-(upgrade?2:0),
    "Wooden Furniture":beds-4,
  };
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
