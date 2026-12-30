import { isHarbourWarehouse } from "../systems/ResourceEconomy.js";
import { VESSELS, vesselsFor } from "../systems/harbour.js";
import { exportStock, loadLimit, MARKETS, quote, sail, voyageProgress } from "../systems/Shipping.js";

// Preserve focus and selection across the inspector's periodic refreshes.
function choices(select, rows) {
  const key = JSON.stringify(rows);
  if (select.dataset.options === key) return;
  const old = select.value;
  select.replaceChildren(...rows.map(([id, label]) => new Option(label, id)));
  if (rows.some(([id]) => old === id)) select.value = old;
  select.dataset.options = key;
}

export function createShippingPanel(el, manager, population) {
  const port = el("berth"), boat = el("boat"), market = el("market");
  const sell = el("sell"), buy = el("buy"), load = el("load"), send = el("sail");
  let site, village, berth, limitKey, warehouse;
  const order = () => ({warehouse, kind:boat.value, destination:market.value, sell:sell.value,
    buy:buy.value, quantity:Number(load.value)});
  el("charter").addEventListener("input", () => update(site));
  send.addEventListener("click", () => {
    if (site !== manager.selected) return;
    if (sail(village, berth, order(), manager.tick)) manager.dispatchEvent(new Event("appearancechange"));
    update(site);
  });

  function update(selected) {
    site = selected;
    village = population.forSite(site);
    const trips = village?.voyages ?? [];
    const lines = trips.map(t => {
      const days = Math.ceil(t.due - manager.tick);
      const {returning, atSea, waiting} = voyageProgress(t, manager.tick);
      const route = VESSELS[t.kind].name+" · "+MARKETS[t.destination].name;
      if (waiting) return route+"\nWaiting for storehouse space · "+t.aboard+" "+t.buy+" aboard";
      const phase = returning ? "Returning" : "Outbound";
      const cargo = returning ? t.aboard+" "+t.buy : t.sent+" "+t.sell;
      return route+"\n"+phase+(atSea ? " at sea" : "")+" · "+days+"d left\n"
        +cargo+" aboard"+(returning ? "" : " → "+t.received+" "+t.buy);
    });
    const last = village?.lastLanding;
    if (last) lines.push("Last delivery · "+last.received+" "+last.buy+" from "+MARKETS[last.destination].name);
    el("fleet").textContent = lines.join("\n");
    warehouse = isHarbourWarehouse(site) ? site : undefined;
    // The same berth can belong to several connected quay sections.
    const berths = warehouse
      ? [...new Set((village?.sites ?? []).flatMap(s => s.berths ?? []))]
      : site.berths;
    const ready = berths.filter(b => b.ready);
    const open = ready.filter(b => b.passage && !trips.some(t => t.key === b.key));
    const stock = village ? exportStock(village, warehouse) : {};
    const waiting = trips.some(t => t.due <= manager.tick && ready.some(b => b.key === t.key));
    const note = !ready.length ? "Finish a jetty or three adjoining quays beside clear water."
      : !ready.some(b => b.passage) ? "No charted passage. Check Navigable rivers in the map legend."
      : !open.length && waiting ? "Free space in a village storehouse to finish unloading."
      : !open.length ? "Choose another landing or wait for a delivery."
      : !Object.keys(stock).length && warehouse ? "Collect goods here or charter from a landing to use village stock."
      : !Object.keys(stock).length ? "Stock a village storehouse with unclaimed goods to trade."
      : "";
    el("harbour-note").textContent = note;
    el("charter").hidden = !!note;
    if (note) {
      if (open.length) {
        const kinds = vesselsFor(Math.max(...open.map(b => b.depth)));
        el("harbour-note").textContent = kinds.map(id => VESSELS[id].name).join(", ")+" · "+note;
      }
      return;
    }

    choices(port, open.map(b => [b.key, (berths.indexOf(b)+1)+" · "+b.passage]));
    berth = open.find(b => b.key === port.value);
    choices(boat, vesselsFor(berth.depth).reverse().map(id => [id, VESSELS[id].name+" · "+VESSELS[id].cargo+" units"]));
    const vessel = VESSELS[boat.value];
    choices(market, Object.entries(MARKETS).filter(([,m]) => !m.ocean || vessel.ocean)
      .map(([id,m]) => [id, m.name+" · "+m.days+" days"]));
    choices(sell, Object.entries(stock).map(([item,n]) => [item, item+" × "+n]));
    choices(buy, MARKETS[market.value].goods.filter(item => item !== sell.value).map(item => [item,item]));
    const max = Math.min(stock[sell.value], loadLimit(vessel, sell.value, buy.value));
    const key = [site.id, boat.value, market.value, sell.value, buy.value].join("/");
    load.max = max;
    if (key !== limitKey) load.value = max;
    limitKey = key;
    if (Number(load.value) > max) load.value = max;
    el("units").value = load.value;
    const deal = quote(village, berth, order());
    send.disabled = !deal;
    el("quote").textContent = deal ? deal.sent+" "+deal.sell+" → "+deal.received+" "+deal.buy
      : "Increase the load or choose another good.";
    el("harbour-note").textContent = warehouse
      ? "Ships from this warehouse. Returns unload here first, then into other village stores."
      : vessel.ocean ? "Knarr · river and overseas trade" : "Local trade · overseas markets require a knarr.";
  }
  return update;
}
