import { createOverlandTrade } from "./OverlandTrade.js";
import { churches } from "../systems/Churches.js";
import { houseMaterials, materialsText } from "../systems/Housing.js";
import { createShippingPanel } from "./ShippingPanel.js";
import { isHarbourStructure } from "../systems/harbour.js";
import { createSupplyPanel } from "./SupplyPanel.js";
import { isHarbourWarehouse, isStore } from "../systems/ResourceEconomy.js";
import { constructionStages, waitingReason, WORKSHOP } from "../systems/Construction.js";
import { fullName, centre } from "../systems/Villagers.js";
import { isResting } from "../systems/FarmWork.js";
import { gardenStatus, isHouse } from "../systems/Gardens.js";
import { TIMBER_RADIUS } from "../systems/WildTimber.js";
import { PLACEMENT_CELLS_PER_TILE } from "../world/grid.js";
import { BUILD_CATEGORIES, BUILDINGS, constructionPhase, productionStatus } from "../systems/BuildingManager.js";
import { DEFAULT_STALL_CANOPY, STALL_CANOPIES } from "../world/market-stall.js";

const describe = (items,separator=" + ") => Object.entries(items).map(([name, count]) => name + (count === 1 ? "" : " × " + count)).join(separator);
const used = buffer => Object.values(buffer).reduce((sum, amount) => sum + amount, 0);
function renderBuffer(list, buffer, expected) {
  const items = new Set([...Object.keys(expected), ...Object.keys(buffer)]);
  list.replaceChildren();
  if (!items.size) {
    const empty = document.createElement("li");
    empty.textContent = "Empty";
    list.append(empty);
  }
  for (const item of items) {
    const row = document.createElement("li");
    const name = document.createElement("span");
    const amount = document.createElement("strong");
    name.textContent = item;
    amount.textContent = buffer[item] ?? 0;
    row.append(name, amount);
    list.append(row);
  }
}
// The tavern keeps ale in its cellar and serves adults every other day.
function tavernStatus(site, village) {
  if (!site.workRate) return "Closed · Assign an innkeeper to open the tavern.";
  const ale = Math.floor(site.inventory.input.Ale ?? 0);
  if (!ale && !village?.aleServings) return "Out of ale · The innkeeper fetches it from a brew house or store.";
  return "Open · Serving ale · " + ale + " in the cellar" + (village?.aleServings ? " · " + village.aleServings + " servings left in the barrel" : "");
}

// `options.garden(house)` starts laying out a garden plot against a house.
// Without it, the request goes out as an "atlas:plant-garden" window event.
export function createBuildingInspector(panel, manager, options = {}) {
  const el = name => panel.querySelector("#building-" + name);
  let selected = null;
  let previous = "";
  const productionButton = el("stock");
  const updateSupply = createSupplyPanel(el, update);
  const canopySelect = el("canopy-style");
  for (const [value, label] of Object.entries(STALL_CANOPIES)) canopySelect.add(new Option(label,value));
  canopySelect.addEventListener("change", () => {
    if (manager.setStallCanopy(selected, canopySelect.value)) update();
  });
  const population = manager.fieldManager.population;
  const overland = createOverlandTrade(el, population?.trade, options.findMerchant);
  const shipping = createShippingPanel(el, manager, population);
  const sourceLabel=document.createElement("label");
  const source=document.createElement("select");
  source.add(new Option("Nearest mature trees","nearest"));
  source.add(new Option("Forestry plots only","plots"));
  sourceLabel.append("Timber source",source);
  const sourceHint=document.createElement("p");
  sourceHint.textContent="Uses local forestry plots and searches for wild trees within "+TIMBER_RADIUS*PLACEMENT_CELLS_PER_TILE+" cells of the camp. Wild trees do not regrow.";
  el("supply").prepend(sourceLabel,sourceHint);
  source.addEventListener("change",()=>{
    if (selected?.type!=="logging-camp") return;
    selected.plotsOnly=source.value==="plots";
    delete selected.forestStatus;
    update();
  });
  const upgradeButton=el("upgrade");
  upgradeButton.addEventListener("click",()=>{
    if (!selected) return;
    if (selected.upgrade) manager.cancelUpgrade(selected);
    else manager.startUpgrade(selected);
  });
  let shownMaterials;
  let shownRevision;
  function upgradePanel() {
    const def=BUILDINGS[selected?.type];
    const show=(def?.beds || def?.churchTier) && !selected.npcTown && !(def.housingTier===1 && selected.construction);
    el("housing").hidden=!show;
    if (!show) return;
    const job=selected.upgrade??selected.construction;
    shownMaterials=job?.materials;
    // During a direct build show its own costs, not the next renovation.
    const target=selected.construction ? null : def.upgradeTo;
    const next=target ? BUILDINGS[target] : def;
    const canUpgrade=target && !job;
    const cancel=selected.upgrade && job.materials;
    upgradeButton.hidden=!(canUpgrade || cancel);
    if(def.churchTier){
      const village=population?.forSite(selected);
      shownRevision=village?.revision;
      const places=def.worshipCapacity;
      const members=village?.congregation(selected).length ?? 0;
      const bill=canUpgrade ? churches[target].renovation : job?.materials;
      const details=[];
      if(target)details.push("Stone Church · "+next.worshipCapacity+" places on the same plot. Services continue during construction.");
      if(bill)details.push(materialsText(bill)+".");
      if(village && !selected.construction){
        const waiting=village.residents.filter(p=>!p.church).length;
        details.push(waiting ? waiting+" villagers still need a place." : "Everyone in the village has a place.");
        if(def.churchTier===2)details.push("Build a cathedral separately on an "+churches.cathedral.width+" × "+churches.cathedral.height+" plot.");
      }
      el("housing-title").textContent=selected.construction ? places+" places when finished" : "Congregation · "+members+" / "+places;
      el("housing-info").textContent=details.join(" ");
      upgradeButton.textContent=cancel ? "Cancel queued upgrade" : "Upgrade to Stone Church";
      return;
    }
    upgradeButton.textContent=cancel ? "Cancel queued upgrade" : "Upgrade to Tier "+next.housingTier;
    el("housing-title").textContent="Tier "+next.housingTier+" · "+next.name.split(" · ")[0]+" · "+next.beds+" beds";
    const bill=canUpgrade ? houseMaterials(target,true) : job?.materials;
    const benefit=next.housingTier===3
      ? "Townhouses use 25% less winter firewood than cottages."
      : "Cottages use one-third less winter firewood than hovels.";
    el("housing-info").textContent=(bill ? materialsText(bill)+". " : "")+
      (target ? "Residents stay during upgrades. " : "")+benefit+
      (target ? " Attached gardens upgrade automatically." : "");
  }
  const plotButton = document.createElement("button");
  plotButton.type="button";
  plotButton.textContent="Draw forestry plot";
  plotButton.hidden=true;
  el("demolish").before(plotButton);
  plotButton.addEventListener("click",()=>window.dispatchEvent(new Event("atlas:plant-forest")));
  // Houses: draw a garden plot, or jump to the one they already have.
  const gardenButton = document.createElement("button");
  gardenButton.type = "button";
  gardenButton.id = "building-garden";
  gardenButton.className = el("stock").className;
  gardenButton.hidden = true;
  el("demolish").before(gardenButton);
  gardenButton.addEventListener("click", () => {
    if (!selected) return;
    const plot = selected.garden;
    if (plot && manager.fieldManager.fields.includes(plot)) {
      manager.select(null);
      manager.fieldManager.select(plot);
    } else if (options.garden) options.garden(selected);
    else window.dispatchEvent(new CustomEvent("atlas:plant-garden", {detail: selected}));
  });
  function syncGardenButton() {
    const home = isHouse(selected);
    gardenButton.hidden = !home;
    if (home) gardenButton.textContent = selected.garden ? "Show garden" : "Draw plot";
  }

  function updateConstruction() {
    const job = selected.upgrade??selected.construction;
    const percent = Math.floor(selected.completion);
    let heading = "Construction complete", detail = "";
    if (job) {
      const stage = constructionPhase(selected);
      const stages = selected.upgrade && BUILDINGS[selected.type].beds
        ? ["Reinforcing walls","Upper floor","Roof and chimney"]
        : constructionStages(selected.upgrade?.target ?? selected.type);
      heading = stage+" / 3 · "+stages[stage-1];
      detail = job.crew.size ? [...job.crew].map(t=>fullName(t.worker)+" · "+(t.action ?? "On the way")).join("\n")
        : waitingReason(population,selected);
    } else if (selected.type === WORKSHOP) {
      const village = population.forSite(selected);
      const sites = [...manager.projects].filter(b=>population.near(...centre(b))===village);
      const working = village.workers(selected).filter(p=>p.buildTask).length;
      detail = !selected.workerCount ? "Assign an adult to build nearby projects."
        : !sites.length ? "Builders ready · No nearby projects."
        : working+" of "+selected.workerCount+" dispatched · "+sites.length+" unfinished";
    }
    const key = [selected.id,percent,heading,detail].join("/");
    if (previous === key) return;
    previous = key;
    el("phase").textContent = heading;
    el("percent").textContent = percent+"%";
    el("progress").value = percent;
    el("crew").textContent = detail;
    el("crew").hidden = !detail;
  }
  function update() {
    if (!selected || selected.npcTown) return;
    const church=BUILDINGS[selected.type].churchTier;
    if (church && shownRevision!==population?.forSite(selected)?.revision) upgradePanel();
    if (selected.construction || selected.upgrade || selected.type === WORKSHOP) {
      if ((church || BUILDINGS[selected.type].beds) && shownMaterials!==(selected.upgrade??selected.construction)?.materials) upgradePanel();
      updateConstruction();
      return;
    }
    if(church)return;
    if(selected.type==="forester") {
      const state=productionStatus(selected);
      if (previous===state) return;
      previous=state;
      productionButton.hidden=false;
      productionButton.textContent=selected.productionPaused?"Resume planting":"Pause planting";
      el("terrain").textContent=state;
      return;
    }
    if (isHarbourWarehouse(selected)) shipping(selected);
    if (isHarbourStructure(selected.type)) {
      el("terrain").textContent = productionStatus(selected);
      return shipping(selected);
    }
    overland(selected);
    if (selected.type === "trade-house") return;
    if (selected.type === "market-stall") {
      const canopy = Object.hasOwn(STALL_CANOPIES, selected.stallCanopy) ? selected.stallCanopy : DEFAULT_STALL_CANOPY;
      if (canopySelect.value !== canopy) canopySelect.value = canopy;
      productionButton.hidden = true;
      return;
    }
    const {recipe, capacity, stocks} = BUILDINGS[selected.type];
    const farm = BUILDINGS[selected.type].role === "Agriculture";
    const barn = selected.type === "barn";
    const tavern = selected.type === "tavern";
    const grain = selected.type === "granary" || selected.type === "small-granary";
    const home = isHouse(selected);
    const plots = farm && manager.fieldManager.fields.filter(f=>f.farmhouse===selected);
    const plot = home && selected.garden && gardenStatus(selected.garden, manager.fieldManager.tick, population);
    const garden = plot ? plot.style + " · " + plot.text : "";
    const sources = recipe?.stockBacked ? manager.productionSources(selected) : undefined;
    const store = isStore(selected);
    const limited = updateSupply(selected, population?.forSite(selected));
    sourceHint.hidden=sourceLabel.hidden || !!selected.plotsOnly;
    const state = store ? (!selected.workerCount ? "Assign a worker to collect goods."
        : used(selected.inventory.output) >= capacity ? "Storehouse full" : "Ready to collect surplus goods")
      : limited && !selected.productionPaused ? "Village limit · Production resumes when a full batch fits."
      : farm ? [plots.map(f=>f.name+" · "+(isResting(f) ? "Fallow" : f.stage)).join(" / ") || "Designate a nearby field or orchard to start farming.", garden].filter(Boolean).join(" · ")
      : barn ? "Herdsmen bring grain to pastures, shear mature sheep for wool and return with hides and carcasses from surplus livestock."
      : tavern ? tavernStatus(selected, population?.forSite(selected))
      : grain ? "Farmers deliver grain, flax and orchard fruit here."
      : home ? garden || "No garden yet. Use Draw plot to lay one out beside the house and grow Vegetables." : productionStatus(selected, sources);
    const {input, output} = selected.inventory;
    const key = JSON.stringify([selected.id, input, output, state, selected.workRate, !!selected.garden, !!selected.productionPaused]);
    if (previous === key) return;
    previous = key;
    syncGardenButton();
    // A house only shows its store once it has a garden or something in it.
    if (home && !farm && !BUILDINGS[selected.type].seats) el("production").hidden = !Object.keys(output).length && !selected.garden;
    el("buffers").hidden = farm || (home && !Object.keys(output).length);
    el("input").closest("section").hidden = store || grain || home || barn;
    el("output").closest("section").hidden = tavern;
    el("output-label").textContent = isHarbourWarehouse(selected) ? "Shipping cargo" : store ? "Stored goods" : grain ? "Stored crops" : home ? "Household stores" : "Outputs";
    el("production-title").textContent = store ? "Storage" : farm ? "Fields and orchards" : barn ? "Husbandry" : tavern ? "Ale cellar" : grain ? "Storage" : home ? "Household" : "Production";
    el("recipe").hidden = store || farm || grain || home || tavern || barn;
    el("state").textContent = recipe && selected.type!=="logging-camp" && !limited && selected.workRate && !selected.productionPaused ? state + " · " + selected.workRate + "× output rate" : state;
    el("input-capacity").textContent = used(input) + " / " + capacity;
    el("output-capacity").textContent = home && !capacity ? String(used(output)) : used(output) + " / " + capacity;
    renderBuffer(el("input"), input, recipe?.inputs ?? stocks ?? {});
    renderBuffer(el("output"), output, barn ? {Wool:1, Carcasses:1, Hides:1} : recipe?.outputs ?? {});
    productionButton.hidden = !recipe;
    productionButton.textContent = selected.productionPaused ? "Resume production" : "Pause production";
  }

  const close = () => manager.select(null);
  const confirm = el("confirm");
  el("close").addEventListener("click", close);
  el("demolish").addEventListener("click", () => { confirm.hidden = false; el("keep").focus(); });
  el("keep").addEventListener("click", () => { confirm.hidden = true; el("demolish").focus(); });
  el("remove").addEventListener("click", () => {
    if (selected) manager.demolish(selected);
  });
  productionButton.addEventListener("click", () => {
    if (selected && manager.setProductionPaused(selected, !selected.productionPaused)) update();
  });
  window.addEventListener("keydown", event => { if (event.key === "Escape" && selected) close(); });

  function syncSelection() {
    selected = manager.selected;
    confirm.hidden = true;
    panel.hidden = !selected;
    const building = !!(selected?.construction || selected?.upgrade);
    upgradePanel();
    const workshop = !selected?.npcTown && selected?.type === WORKSHOP;
    el("construction").hidden = !building && !workshop;
    productionButton.hidden = true;
    const stall = !selected?.npcTown && !building && selected?.type === "market-stall";
    el("overland").hidden = !stall && (building || !!selected?.npcTown || selected?.type!=="trade-house");
    el("canopy").hidden = !stall;
    el("shipping").hidden = !selected || !!selected.npcTown || building || !(isHarbourStructure(selected.type) || isHarbourWarehouse(selected));
    el("supply").hidden=true;
    sourceLabel.hidden=selected?.type!=="logging-camp";
    if (!sourceLabel.hidden) source.value=selected.plotsOnly?"plots":"nearest";
    plotButton.hidden=building || !!selected?.npcTown || !["forester","logging-camp"].includes(selected?.type);
    el("production").hidden = !!BUILDINGS[selected?.type]?.churchTier || selected?.type==="forester" || isHarbourStructure(selected?.type) || !!selected?.npcTown || building || workshop || stall || selected?.type==="trade-house" || !!BUILDINGS[selected?.type]?.seats || (!!BUILDINGS[selected?.type]?.beds && !Object.keys(selected.inventory.output).length && !selected.garden);
    syncGardenButton();
    if (!selected) return;
    const {name, role, recipe, category} = BUILDINGS[selected.type];
    el("title").textContent = selected.npcTown ? name : name + " #" + selected.id;
    const tier=BUILDINGS[selected.type].housingTier ?? BUILDINGS[selected.type].churchTier;
    el("category").textContent = BUILD_CATEGORIES.find(entry => entry.id === category).name + " · " +
      (tier ? "Tier "+tier+(selected.upgrade?" · Upgrading":"") : role);
    el("terrain").textContent = selected.npcTown ? "NPC town · "+selected.npcTown : selected.terrainStatus + (!building && !workshop ? " · 100% complete" : "");
    const {u0, v0, u1, v1} = selected;
    const tileU = Math.floor(u0), tileV = Math.floor(v0);
    const cell = offset => offset * PLACEMENT_CELLS_PER_TILE + 1;
    el("coordinates").textContent = "Tile " + tileU + ", " + tileV
      + " · Cell " + cell(u0 - tileU) + ", " + cell(v0 - tileV)
      + " · " + (u1 - u0) * PLACEMENT_CELLS_PER_TILE + " × " + (v1 - v0) * PLACEMENT_CELLS_PER_TILE + " cells";
    el("recipe").textContent = selected.type==="logging-camp" ? "1 mature tree → "+recipe.outputs.Logs+" Logs" : recipe
      ? (describe(recipe.inputs,recipe.anyInput ? " or " : " + ") || "Local resources") + " → " + describe(recipe.outputs) + " · " + recipe.days + " days"
      : "No recipe assigned";
    previous = "";
    update();
  }
  manager.addEventListener("selection",syncSelection);
  manager.addEventListener("upgradechange",({detail})=>{ if (detail===selected) syncSelection(); });
  manager.addEventListener("completed",({detail})=>{ if (detail === selected) syncSelection(); });

  return {update};
}
