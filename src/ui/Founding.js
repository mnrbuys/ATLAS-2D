import { TERRAIN_FADE_END } from "../config.js";
import { WORKSHOP } from "../systems/Construction.js";
import { FOUNDING_SETTLERS, SQUARE_CELLS, WORKSHOP_REACH, reachFromSquare, squareAt, squareCentre, squarePath } from "../systems/hamlet.js";
import { project, unproject } from "../world/grid.js";
import { Road } from "../world/roads.js";

const el = id => document.getElementById(id);

const roots = ["Ash","Alder","Briar","Bracken","Hart","Hazel","Elm","Fox","Oak","Raven","Thorn","Willow"];
const endings = ["brook","bury","combe","dale","field","ford","ham","hurst","stead","ton","wick","worth"];

function randomName(previous) {
  const count = roots.length * endings.length;
  const index = Math.floor(Math.random() * count);
  const nameAt = n => roots[Math.floor(n / endings.length)] + endings[n % endings.length];
  const name = nameAt(index);
  return name === previous ? nameAt((index+1)%count) : name;
}
export function createFounding({map, camera, hud, renderer, buildings, roadManager, population, buildMenu, onFounded, onSettled}) {
  const panel = el("founding"), title = el("founding-title"), status = el("founding-status");
  const back = el("founding-back"), grantButton = el("founding-workshop");
  let stage = "idle", district = null, square = null, village = null;
  const preview = el("founding-preview"), base = preview.querySelector(".square-base");
  const dialog = el("name-settlement"), input = el("settlement-name");
  let districtsReady = false, granting = false, hover = null, pending = null;
  let pointer = null;

  function show() {
    status.classList.remove("blocked");
    panel.hidden = stage === "idle" || stage === "done";
    back.hidden = stage !== "site";
    grantButton.hidden = stage !== "workshop" || granting;
    if (stage === "district") {
      title.textContent = "Choose a site";
      status.textContent = districtsReady
        ? "Zoom in anywhere on land, or select a historic district."
        : "The historic districts are still being drawn…";
    } else if (stage === "site") {
      title.textContent = "Found a hamlet in " + district.name;
      status.textContent = camera.zoom < TERRAIN_FADE_END
        ? "Zoom in and choose open, dry ground."
        : `Click open, dry ground inside ${district.name} to lay the ${SQUARE_CELLS} × ${SQUARE_CELLS} gravel square.`;
    } else if (stage === "workshop") {
      title.textContent = village?.name ?? "Your hamlet";
      status.textContent = granting
        ? `Place the Builders’ Workshop within ${WORKSHOP_REACH} tiles of the square. It is raised at once.`
        : `${FOUNDING_SETTLERS} settlers have gathered on the square. Place your free Builders’ Workshop to begin.`;
    }
  }

  function clearPreview() {
    hover = null;
    preview.hidden = true;
    map.classList.remove("founding-site");
  }

  hud.onVisitSubregion(place => {
    if (stage !== "district" && stage !== "site") return;
    district = place;
    stage = "site";
    clearPreview();
    show();
  });

  // Placement always uses the district under the snapped square, even
  // after a pan across a boundary or with the border overlay disabled.
  function candidate(rect) {
    const here = renderer.subregionAt(...project(...squareCentre(rect)));
    if (!here) {
      district = null;
      stage = "district";
      show();
      return {rect, reason:"Choose open, dry ground in a district."};
    }
    if (district?.name !== here.name || stage !== "site") {
      district = here;
      stage = "site";
      show();
    }
    // The square has the workshop's 4 × 4 footprint: reuse its dry-land and
    // obstacle rules, then make sure the gravel road itself can be laid.
    const site = buildings.validate(WORKSHOP, rect.u0, rect.v0, 0);
    if (site.reason) return {rect, reason: site.reason};
    const road = roadManager.plan(squarePath(rect), Road.GRAVEL, false, true);
    return {rect, reason: road.reason};
  }

  function refresh(position = pointer) {
    pointer = position;
    if (pending || !districtsReady || (stage !== "district" && stage !== "site")) return;
    if (camera.zoom < TERRAIN_FADE_END || camera.targetZoom < TERRAIN_FADE_END) {
      if (!preview.hidden) {
        clearPreview();
        stage = "district";
        district = null;
        show();
      }
      return;
    }
    const world = position ? camera.worldAt(...position) : [camera.x,camera.y];
    const rect = squareAt(...unproject(...world));
    if (!hover || hover.rect.u0 !== rect.u0 || hover.rect.v0 !== rect.v0) {
      hover = candidate(rect);
      status.textContent = hover.reason || "Select this site to name your settlement.";
      status.classList.toggle("blocked", !!hover.reason);
      preview.classList.toggle("blocked", !!hover.reason);
    }
    // Project three corners so the square stays exactly aligned while
    // zooming. The flag remains legible even at countryside scale.
    const at = (u,v) => camera.screenAt(...project(u,v));
    const {u0,v0,u1,v1} = rect;
    const [x,y] = at(...squareCentre(rect));
    const [a,b] = at(u0,v0), [c,d] = at(u1,v0), [e,f] = at(u0,v1);
    preview.style.transform = `translate(${x}px,${y}px)`;
    base.style.transform = `matrix(${(c-a)/64},${(d-b)/64},${(e-a)/64},${(f-b)/64},${a-x},${b-y})`;
    preview.hidden = false;
    map.classList.add("founding-site");
  }

  function offerWorkshop() {
    granting = true;
    buildMenu.grant(WORKSHOP, {
      label: "Founding grant: raised at once, no builders needed",
      check: rect => reachFromSquare(square, rect) > WORKSHOP_REACH
        ? `Keep it within ${WORKSHOP_REACH} tiles of the gravel square.` : "",
      onPlaced() {
        granting = false;
        stage = "done";
        show();
        onSettled?.();
      },
      onCancel() {
        granting = false;
        show();
      },
    });
    show();
  }

  function found(rect, name) {
    const road = roadManager.place(squarePath(rect), Road.GRAVEL, false, true);
    if (road.reason) {
      hover = null;
      status.classList.add("blocked");
      preview.classList.add("blocked");
      status.textContent = road.reason;
      return;
    }
    square = rect;
    village = population.found(name, rect);
    clearPreview();
    hud.setHome(village.name, squareCentre(square));
    stage = "workshop";
    document.body.classList.remove("pre-founding");
    camera.flyTo(...project(...squareCentre(rect)), Math.max(camera.zoom, camera.settlementZoom));
    onFounded?.(village);
    offerWorkshop();
  }

  function suggestName() {
    input.value = randomName(input.value);
    input.setCustomValidity("");
    input.select();
  }
  function changeSite() {
    pending = null;
    dialog.close();
    refresh();
  }
  el("randomise-name").addEventListener("click", suggestName);
  el("move-square").addEventListener("click", changeSite);
  dialog.addEventListener("cancel", event => {
    event.preventDefault();
    changeSite();
  });
  dialog.addEventListener("keydown", event => event.stopPropagation());
  input.addEventListener("input", () => input.setCustomValidity(""));
  el("name-form").addEventListener("submit", event => {
    event.preventDefault();
    if (!pending) return;
    const name = input.value.trim();
    if (!name) {
      input.setCustomValidity("Enter a settlement name.");
      input.reportValidity();
      return;
    }
    const rect = pending;
    pending = null;
    dialog.close();
    found(rect, name);
  });
  back.addEventListener("click", () => {
    clearPreview();
    stage = "district";
    district = null;
    camera.fitIsland();
    show();
  });
  grantButton.addEventListener("click", offerWorkshop);

  return {
    get stage() { return stage; },
    get running() { return stage === "workshop" || stage === "done"; },
    get home() { return square ? squareCentre(square) : null; },
    get village() { return village; },
    begin() {
      stage = "district";
      district = null;
      document.body.classList.add("pre-founding");
      camera.fitIsland();
      show();
    },
    districtsLoaded() {
      districtsReady = true;
      show();
      refresh();
    },
    // Map clicks while choosing a site. Atlas-scale clicks still pick a
    // different district, so only claim clicks once zoomed in.
    pickAt(x, y) {
      if ((stage !== "district" && stage !== "site") || camera.zoom < TERRAIN_FADE_END) return false;
      if (!districtsReady || pending) return true;
      refresh([x,y]);
      if (!hover) return true;
      const {rect, reason} = hover;
      if (reason) {
        status.textContent = reason + " Try another spot.";
        status.classList.add("blocked");
      } else {
        status.classList.remove("blocked");
        pending = rect;
        el("name-district").textContent = district.name + " · " + SQUARE_CELLS + " × " + SQUARE_CELLS + " gravel square";
        if (!input.value.trim()) suggestName();
        dialog.showModal();
        input.select();
      }
      return true;
    },
    save() {
      return {stage, district: district?.name ?? null, square};
    },
    restore(state, restoredVillage) {
      if (!state?.square || !["workshop", "done"].includes(state.stage)) return;
      square = state.square;
      district = {name: state.district};
      village = restoredVillage ?? null;
      stage = state.stage;
      if (village) hud.setHome(village.name, squareCentre(square));
      document.body.classList.remove("pre-founding");
      if (stage === "workshop") offerWorkshop();
      else show();
    },
    refresh,
  };
}
