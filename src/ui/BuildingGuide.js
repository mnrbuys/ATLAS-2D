const functions = {
  "builders-workshop":"Sends builders to construct and upgrade buildings.",
  school:"Educates children before they enter a trade.",
  tavern:"Serves ale to adults to improve morale.",
  barn:"Feeds livestock, shears sheep and collects carcasses and hides.",
  forester:"Plants saplings and replaces felled trees in forestry plots.",
  "logging-camp":"Fells mature trees in forestry plots or nearby woodland for logs.",
  "hunters-lodge":"Supplies game for food and hides for tailors and tanners.",
  fishery:"Catches fish along the waterfront.",
  "fish-pond":"Raises fish for the settlement.",
  saltern:"Concentrates seawater into brine for the salt house.",
  "surface-mine":"Extracts ore from exposed rock for the bloomery.",
  "deep-mine":"Extracts larger batches of ore for the bloomery.",
  quarry:"Cuts rough stone for the mason.",
  "clay-pit":"Digs clay for the potter’s workshop.",
  "trade-house":"Connect the entrance to a town by road. Choose goods to barter with visiting carts, up to 40 units per visit.",
  "market-stall":"Connect the entrance to a town by road. Choose goods to barter with travelling merchants, up to 12 units per visit.",
  "timber-quay":"Extends the waterfront. Three aligned quays can form a berth.",
  "wooden-jetty":"Provides a berth on each side for trading vessels.",
  "sheep-pasture":"Grazes sheep for wool.",
  "cow-pasture":"Grazes cattle for milk and meat.",
};

export function buildingDescription(entry) {
  if(entry.beds)return `Houses up to ${entry.beds} villagers. A garden can supply vegetables.`;
  if(entry.churchTier)return `Provides worship space for up to ${entry.worshipCapacity} villagers.`;
  if(entry.role==="Agriculture")return "Sends farmers to tend fields and orchards and deliver harvests to granaries.";
  if(entry.role==="Storage"){
    if(entry.id.includes("granary"))return `Stores up to ${entry.capacity} units of grain, flax and fruit.`;
    if(entry.category==="harbour")return `Stores up to ${entry.capacity} units of cargo for imports and exports by ship.`;
    if(entry.id.includes("storehouse"))return `Collects and stores up to ${entry.capacity} units of local goods.`;
  }
  if(functions[entry.id])return functions[entry.id];
  if(entry.recipe){
    const {inputs,outputs,anyInput}=entry.recipe;
    const materials=Object.keys(inputs).join(anyInput?" or ":" and ").toLowerCase();
    const products=Object.keys(outputs).join(" and ").toLowerCase();
    return materials ? `Turns ${materials} into ${products}.` : `Produces ${products}.`;
  }
  return entry.role;
}
