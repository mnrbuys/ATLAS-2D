import { paintResource, settlementStock } from "./resource-icons.js";
import { buildings } from "../systems/BuildingManager.js";

// The player's settlement: every site that is not part of an NPC town, once
// a hamlet has been founded (or a save restored).
const playerSettlement = () => document.body.classList.contains("pre-founding") ? null : {sites: buildings};

const SIZE = 26;
const STYLE = `
#resource-hud{position:fixed;z-index:24;top:calc(var(--header-height,64px) + 8px);left:50%;transform:translateX(-50%);
  max-width:min(92vw,980px);display:flex;align-items:center;gap:6px;padding:5px 8px;border-radius:10px;
  background:rgba(27,33,25,.82);color:#efe6cf;border:1px solid rgba(214,196,150,.35);
  box-shadow:0 6px 18px rgba(0,0,0,.35);backdrop-filter:blur(6px);font:600 12px/1.1 Georgia,serif}
#resource-hud[hidden]{display:none}
#resource-hud .rh-toggle{flex:none;border:0;background:transparent;color:inherit;font:inherit;cursor:pointer;padding:3px 6px;border-radius:6px}
#resource-hud .rh-toggle:focus-visible,#resource-hud li:focus-visible{outline:2px solid #e3c779;outline-offset:1px}
#resource-hud ul{display:flex;flex-wrap:wrap;gap:4px 8px;margin:0;padding:0;list-style:none;max-height:76px;overflow:auto}
#resource-hud li{display:flex;align-items:center;gap:3px;padding:1px 4px 1px 1px;border-radius:6px;background:rgba(239,230,207,.07)}
#resource-hud li canvas{width:${SIZE}px;height:${SIZE}px;flex:none}
#resource-hud li output{min-width:2ch;font-variant-numeric:tabular-nums}
#resource-hud li.rh-changed output{color:#e8c66a}
#resource-name{position:fixed;z-index:25;pointer-events:none;padding:5px 9px;border:1px solid #b7995d;
  border-radius:4px;background:#22291e;color:#fff1cd;font:600 13px Georgia,serif;box-shadow:0 3px 10px #151e1a80}
#resource-hud .rh-empty{opacity:.7;font-weight:400;font-style:italic}
#resource-hud.rh-collapsed ul,#resource-hud.rh-collapsed .rh-empty{display:none}
`;

const thumbnails = new Map();
// Thumbnails are painted once per good and copied into each list entry.
function thumbnail(item) {
  if (!thumbnails.has(item)) {
    const canvas = document.createElement("canvas"), scale = Math.max(2, Math.ceil(devicePixelRatio || 1));
    canvas.width = canvas.height = SIZE * scale;
    const ctx = canvas.getContext("2d");
    ctx.scale(SIZE * scale / 32, SIZE * scale / 32);
    paintResource(ctx, item);
    thumbnails.set(item, canvas);
  }
  return thumbnails.get(item);
}

export function createResourceHUD(getVillage = playerSettlement, interval = 500) {
  if (!document.getElementById("resource-hud-style")) {
    const style = document.createElement("style");
    style.id = "resource-hud-style";
    style.textContent = STYLE;
    document.head.append(style);
  }
  const root = document.createElement("section");
  root.id = "resource-hud";
  root.setAttribute("aria-label", "Settlement resources");
  root.hidden = true;
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "rh-toggle";
  toggle.setAttribute("aria-expanded", "true");
  toggle.title = "Show or hide settlement stock";
  const list = document.createElement("ul");
  list.setAttribute("aria-live", "off");
  const empty = document.createElement("span");
  empty.className = "rh-empty";
  empty.textContent = "No goods in store yet";
  root.append(toggle, list, empty);
  // Keep the name outside the scrollable list so the last row can show it.
  const tooltip = document.createElement("div");
  tooltip.id = "resource-name";
  tooltip.hidden = true;
  tooltip.setAttribute("aria-hidden", "true"); // Each row already announces its name and quantity.
  document.body.append(root, tooltip);

  function showName(li, item) {
    const rect = li.getBoundingClientRect();
    tooltip.textContent = item;
    tooltip.hidden = false;
    const left = rect.left + (rect.width - tooltip.offsetWidth) / 2;
    tooltip.style.left = Math.max(4, Math.min(left, innerWidth - tooltip.offsetWidth - 4)) + "px";
    tooltip.style.top = (rect.bottom + tooltip.offsetHeight + 6 <= innerHeight
      ? rect.bottom + 6 : rect.top - tooltip.offsetHeight - 6) + "px";
  }
  const hideName = () => { tooltip.hidden = true; };
  list.addEventListener("scroll", hideName);
  window.addEventListener("resize", hideName);
  toggle.addEventListener("click", hideName);

  const header = document.querySelector("header");
  const measure = () => header && document.documentElement.style.setProperty("--header-height", header.offsetHeight + "px");
  measure();
  addEventListener("resize", measure);

  const rows = new Map();
  let last = "";
  toggle.addEventListener("click", () => {
    const open = toggle.getAttribute("aria-expanded") !== "true";
    toggle.setAttribute("aria-expanded", String(open));
    root.classList.toggle("rh-collapsed", !open);
  });

  function row(item) {
    let entry = rows.get(item);
    if (entry) return entry;
    const li = document.createElement("li");
    li.tabIndex = 0;
    li.addEventListener("pointerenter", () => showName(li, item));
    li.addEventListener("pointerleave", hideName);
    li.addEventListener("focus", () => showName(li, item));
    li.addEventListener("blur", hideName);
    const canvas = document.createElement("canvas"), source = thumbnail(item);
    canvas.width = source.width; canvas.height = source.height;
    canvas.getContext("2d").drawImage(source, 0, 0);
    canvas.setAttribute("aria-hidden", "true");
    const count = document.createElement("output");
    li.append(canvas, count);
    entry = {li, count, value: -1, timer: 0};
    rows.set(item, entry);
    return entry;
  }

  const hud = {
    element: root,
    update() {
      const village = getVillage();
      root.hidden = !village;
      if (!village) return hideName();
      const stock = settlementStock(village);
      const key = [...stock].map(([k, n]) => k + ":" + n).join("|");
      if (key === last) return;
      last = key;
      let total = 0;
      const shown = [];
      for (const [item, n] of stock) {
        total += n;
        const entry = row(item);
        if (entry.value !== n) {
          if (entry.value >= 0) {
            entry.li.classList.add("rh-changed");
            clearTimeout(entry.timer);
            entry.timer = setTimeout(() => entry.li.classList.remove("rh-changed"), 900);
          }
          entry.value = n;
          entry.count.textContent = n.toLocaleString();
          entry.li.setAttribute("aria-label", item + ", " + n);
        }
        shown.push(entry.li);
      }
      for (const [item, entry] of rows) if (!stock.has(item)) entry.value = -1;
      if (shown.length !== list.children.length || shown.some((li,i) => li !== list.children[i])) {
        hideName();
        list.replaceChildren(...shown);
      }
      empty.hidden = shown.length > 0;
      toggle.textContent = "Stores · " + total.toLocaleString();
      toggle.setAttribute("aria-label", "Settlement stores, " + total + " goods. " + (toggle.getAttribute("aria-expanded") === "true" ? "Hide" : "Show") + " list");
    },
  };
  // Stock changes as workers haul and workshops finish batches; a light
  // poll keeps the strip current without hooking every inventory change.
  hud.update();
  setInterval(hud.update, interval);
  return hud;
}
