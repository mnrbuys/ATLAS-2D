import { isStore, stockTotal } from "./ResourceEconomy.js";

// Inspector line for buildings that hold goods rather than make them. A
// storehouse only fills while a storekeeper is assigned to fetch goods.
export function storageStatus(building, def) {
  const held = Math.floor(stockTotal(building.inventory?.output ?? {}));
  const load = held + " / " + def.capacity;
  if (isStore(building)) {
    if (!building.workerCount) return "Idle · Assign a storekeeper to collect goods · " + load;
    if (held >= def.capacity) return "Full · " + load;
    return (held ? "Storing · " : "Storekeeper collecting surplus goods · ") + load;
  }
  if (building.type === "barn") {
    if (!building.workerCount) return "Assign a herdsman to milk, shear and feed the livestock · " + load;
    return "Holds milk, wool, hides and carcasses · " + load;
  }
  return "Storing · " + load;
}
