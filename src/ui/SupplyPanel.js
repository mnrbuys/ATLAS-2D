import { BUILDINGS } from "../systems/BuildingManager.js";
import { wanted } from "../systems/Haulage.js";
import { collectableGoods, goods, isStore, priorities, stockReport, stockTotal, targets } from "../systems/ResourceEconomy.js";

const suppliers = new Map([
  ["Wheat Grain", ["Granary"]], ["Barley", ["Granary"]],
  ["Carcasses", ["Barn"]], ["Raw Milk", ["Barn"]],
]);
for (const def of Object.values(BUILDINGS)) {
  for (const item of collectableGoods(def)) {
    if (!suppliers.has(item)) suppliers.set(item, []);
    suppliers.get(item).push(def.name);
  }
}

export function createSupplyPanel(el, refresh) {
  const priority = el("priority"), collect = el("collect"), limit = el("limit");
  for (const name of priorities) priority.add(new Option(name, name));
  collect.add(new Option("All goods", ""));
  for (const item of goods(BUILDINGS)) collect.add(new Option(item, item));
  limit.add(new Option("Unlimited", ""));
  for (const n of targets) limit.add(new Option(String(n), String(n)));

  let site, village, product, last;
  priority.addEventListener("change", () => {
    site.supplyPriority = priority.value;
    refresh();
  });
  collect.addEventListener("change", () => {
    site.collectItem = collect.value || undefined;
    refresh();
  });
  limit.addEventListener("change", () => {
    village.stockTargets ??= {};
    if (limit.value) village.stockTargets[product] = Number(limit.value);
    else delete village.stockTargets[product];
    refresh();
  });

  // Inspect only the selected village, at the inspector's existing cadence.
  // Keep the selects and the open/closed ledger intact on stock changes.
  return function update(selected, settlement) {
    site = selected;
    village = settlement;
    const def = BUILDINGS[site.type], storage = isStore(site);
    const inputs = wanted(def) ?? {}, ingredients = Object.keys(inputs);
    product = Object.keys(def.recipe?.outputs ?? {})[0];
    const visible = village && (storage || product || ingredients.length || def.role === "Storage");
    el("supply").hidden = !visible;
    if (!visible) return false;

    const {rows, inbound} = stockReport(village, site);
    const target = village.stockTargets?.[product];
    const stock = rows.find(row => row.item === product)?.stock ?? 0;
    const blocked = target != null && !!product && stock + def.recipe.outputs[product] > target;
    const missing = ingredients.filter(item => (site.inventory.input[item] ?? 0) < inputs[item]);
    const available = item => rows.some(row => row.item === item && row.stock > row.reserved);
    const needsStock = def.recipe?.anyInput ? missing.length===ingredients.length && missing.some(available)
      : missing.length && missing.every(available);
    const waiting = !inbound.length && needsStock && site.workRate && !site.productionPaused && !blocked
      && (!def.recipe || stockTotal(site.inventory.output) + stockTotal(def.recipe.outputs) <= def.capacity);
    const key = JSON.stringify([site.id, site.type, waiting, site.supplyPriority, site.collectItem, village.stockTargets, rows, inbound]);
    if (key === last) return blocked;
    last = key;
    priority.parentElement.hidden = !ingredients.length;
    priority.value = site.supplyPriority ?? "Normal";
    collect.parentElement.hidden = !storage;
    collect.value = site.collectItem ?? "";
    limit.parentElement.hidden = !product;
    if (product) {
      el("limit-label").textContent = product + " limit · village";
      limit.value = String(target ?? "");
    }
    el("chain").textContent = storage ? "Collection settings apply to new trips. Workshops take priority."
      : (def.recipe?.anyInput ? "Use either material, one per batch.\n" : "") + ingredients.map(item => item + " ← " + (suppliers.get(item) ?? ["Storehouse"]).join(" or ")).join("\n");
    el("inbound").textContent = waiting ? "No delivery scheduled. Check access and worker assignments." : inbound.map(t =>
      (t.loaded ? "Carrying " : "Fetching ") + t.quantity + " × " + t.item + " from #" + t.source).join("\n");

    const body = el("ledger");
    body.replaceChildren();
    for (const {item, stock, reserved} of rows) {
      const tr = document.createElement("tr");
      for (const value of [item, stock, reserved, village.stockTargets?.[item] ?? "—"]) {
        const cell = document.createElement("td");
        cell.textContent = value;
        tr.append(cell);
      }
      body.append(tr);
    }
    if (!rows.length) {
      const cell = document.createElement("td");
      cell.colSpan = 4;
      cell.textContent = "No finished stock yet";
      body.insertRow().append(cell);
    }
    return blocked;
  };
}
