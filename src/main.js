import { makeBoatLayer } from "./render/trading-boats.js";
import { FrameSchedule } from "./frame-schedule.js";
import { beginFrame, endFrame, measure, profiling, setSceneReader } from "./performance-timings.js";
import { Camera } from "./camera/camera.js";
import { TERRAIN_FADE_END, TERRAIN_FADE_START } from "./config.js";
import { TerrainGen } from "./TerrainGen.js";
import { bindCameraControls } from "./camera/controls.js";
import { approach, clamp, fade } from "./math.js";
import { makeRiverNavigation } from "./render/river-navigation.js";
import { makeContours } from "./render/contours.js";
import { atmosphere } from "./render/atmosphere.js";
import { makeClouds } from "./render/clouds.js";
import { createMapRenderer } from "./render/map-renderer.js";
import { makeCompass, makePaperGrain } from "./ui/decoration.js";
import { createHud } from "./ui/hud.js";
import { createCalendarHUD } from "./ui/CalendarHUD.js";
import { FieldManager, bindFieldTool } from "./systems/FieldManager.js";
import { RoadManager } from "./systems/RoadManager.js";
import { bindRoadTool } from "./ui/RoadTool.js";
import { Trade } from "./systems/Trade.js";
import { merchantRoads } from "./systems/MerchantRoads.js";
import { Villagers } from "./systems/Villagers.js";
import { foundTowns } from "./systems/village-sites.js";
import { BuildingManager } from "./systems/BuildingManager.js";
import { createBuildMenu } from "./ui/BuildMenu.js";
import { createSettlementHud } from "./ui/SettlementHud.js";
import { createVillagerInspector } from "./ui/VillagerInspector.js";
import { createBuildingInspector } from "./ui/BuildingInspector.js";
import { createFieldInspector } from "./ui/FieldInspector.js";
import { Calendar } from "./systems/Calendar.js";
import { Weather, makeWeatherEffects } from "./systems/Weather.js";
import { seasonalLayers } from "./render/seasonal.js";
import { loadSubregions } from "./world/subregions.js";
import { loadHabitat } from "./world/habitat.js";
import { loadElevation } from "./world/elevation.js";
import { project, unproject } from "./world/grid.js";
import { createTitleScreen } from "./ui/TitleScreen.js";
import { createFounding } from "./ui/Founding.js";
import { legacyPlaces, places } from "./world/geography.js";
import { applyGame, captureBaseline, serializeGame, writeSave, listSaves, worldOf, LEGACY_WORLD, CURRENT_WORLD } from "./systems/SaveGame.js";

const notice = document.getElementById("notice");
let title = null;

function loading(message) {
  notice.textContent = message;
  title?.status(message);
  return new Promise(resolve => setTimeout(resolve, 0));
}

async function start() {
  const map = document.getElementById("map");
  const camera = new Camera(matchMedia("(max-width: 760px)"), matchMedia("(prefers-reduced-motion: reduce)"));
  const subregionData = loadSubregions();
  const [elevation, cover] = await Promise.all([loadElevation(), loadHabitat()]);
  await loading("Building terrain and waterways…");
  const terrainStart=profiling?performance.now():0;
  const terrain = new TerrainGen(undefined, elevation, cover);
  const terrainMs=profiling?performance.now()-terrainStart:0;
  const query = new URLSearchParams(window.location.search);
  const calendar = new Calendar({
    year: Number(query.get("year") ?? 1066),
    month: Number(query.get("month") ?? 3),
    day: Number(query.get("day") ?? 1),
    speed: Number(query.get("speed") ?? 1),
  });
  const fields = new FieldManager(terrain, calendar.tick);
  const buildings = new BuildingManager(terrain, fields, calendar.tick);
  fields.setBuildingOverlap(rect => buildings.overlaps(rect));
  const roadManager = new RoadManager();
  // If older worlds exist, ask which game to open before constructing roads
  // and towns. Otherwise keep preloading the current atlas behind the menu.
  const chooseFirst = listSaves().some(entry => entry.data && worldOf(entry.data) === LEGACY_WORLD);
  const choice = chooseFirst ? await title.chooseWorld() : null;
  const world = choice ? worldOf(choice.data) : CURRENT_WORLD;
  const legacy = world === LEGACY_WORLD;
  const locations = legacy ? legacyPlaces : places;
  await loading("Preparing the atlas view…");
  const renderer = await createMapRenderer(map, terrain, fields, buildings, roadManager, legacy);
  const towns = foundTowns(buildings,roadManager,renderer.roads,locations);
  const population = new Villagers(buildings, towns);
  population.trade = new Trade({towns: population.npcTowns, path: merchantRoads(roadManager), pace: 12});
  population.trade.addEventListener("traded", ({detail: {town,given,taken}}) => {
    const list = stock => Object.entries(stock).map(([item,n])=>n+" "+item).join(", ");
    if (Object.keys(taken).length) say(town+" · Sent "+list(given)+" · Received "+list(taken));
  });
  // Everything above is rebuilt identically on every start; saves only
  // record the player's changes on top of it.
  const baseline = captureBaseline({buildings, fields, roadManager},world);
  const contourToggle = document.getElementById("contours-toggle");
  contourToggle.checked = false;
  const contours = makeContours(map, terrain, contourToggle, document.getElementById("contour-spacing"));
  const drawBoats = makeBoatLayer(map, buildings.waterProbe);
  const navigation = makeRiverNavigation(map, renderer, camera);

  makePaperGrain();
  makeCompass();
  const clouds = makeClouds(document.getElementById("atmosphere"), terrain);
  const weather = new Weather();
  const weatherEffects = makeWeatherEffects(document.getElementById("weather-effects"));
  const calendarHUD = createCalendarHUD(document.getElementById("calendar-hud"), calendar);
  const subregionToggle = document.getElementById("subregions-toggle");
  subregionToggle.disabled = true;
  const subregionStatus = document.getElementById("subregions-status");
  subregionStatus.textContent = " (loading…)";
  subregionToggle.addEventListener("change", () => { needsRender = true; });
  const hud = createHud(camera, renderer.roads, renderer.riverNames, towns.map(t => [t.name, [t.u,t.v]]), locations);
  const canVisitSubregions = () => !subregionToggle.disabled && subregionToggle.checked
    && camera.zoom < TERRAIN_FADE_END
    && !map.classList.contains("demolishing-road");
  let pointer = null;
  let pointerChanged = false;
  let hovered = null;
  function trackSubregionPointer(event) {
    pointer = (event.type === "pointermove" || event.type === "pointerup") && event.pointerType !== "touch" && !event.buttons
      && map.contains(document.elementFromPoint(event.clientX, event.clientY))
      ? [event.clientX, event.clientY] : null;
    pointerChanged = true;
  }
  for (const event of ["pointermove", "pointerdown", "pointerup", "pointerleave", "pointercancel"]) {
    map.addEventListener(event, trackSubregionPointer);
  }
  window.addEventListener("blur", () => { pointer = null; pointerChanged = true; });
  roadManager.addEventListener("roaddemolished", hud.refreshRoads);
  function focusPlacement() {
    const minZoom = 2;
    if (camera.zoom >= minZoom) return;
    if (camera.zoom < TERRAIN_FADE_END) {
      // Return to the player's hamlet rather than a fixed town.
      const home = founding?.home;
      if (home) camera.flyTo(...project(...home), camera.zoom);
      else hud.focusPlace("winchester");
      camera.snapToTarget();
    }
    camera.flyTo(camera.x, camera.y, Math.max(minZoom, camera.zoom));
    camera.snapToTarget();
    needsRender = true;
  }

  const buildMenu = createBuildMenu(document.querySelector(".build-toolbar"), map, camera, buildings, {
    focus: focusPlacement,
    onStart() {
      roadTool.cancel();
      fieldTool.cancel();
      fields.select(null);
      buildings.select(null);
    },
  });
  // Keep the four plot tools together before Construct.
  const plotButtons = document.querySelectorAll(".field-tools [data-plot]");
  const constructButton = document.getElementById("build-toggle");
  if (plotButtons.length && constructButton) {
    plotButtons[plotButtons.length-1].after(constructButton);
    constructButton.setAttribute("aria-label", "Construct");
    constructButton.title = "Construct";
  }
  const fieldTool = bindFieldTool(map, camera, fields, {
    plotButtons,
    cancel: document.getElementById("field-cancel"),
    save: document.getElementById("field-save"),
    redraw: document.getElementById("field-redraw"),
    status: document.getElementById("field-status"),
    focus() {
      roadTool.cancel();
      buildMenu.cancel();
      buildings.select(null);
      focusPlacement();
    },
  });
  const inspector = createFieldInspector(document.getElementById("field-inspector"), fields,
    document.getElementById("field-signs"), fieldTool);
  const buildingInspector = createBuildingInspector(document.getElementById("building-inspector"), buildings, {
    findMerchant(position) {
      camera.flyTo(...project(...position), Math.max(5,camera.zoom));
      camera.snapToTarget();
      needsRender = true;
    }
  });
  const roadTool = bindRoadTool(map, camera, roadManager, {
    focus: focusPlacement,
    onStart() {
      fieldTool.cancel();
      buildMenu.cancel();
      fields.select(null);
      buildings.select(null);
    },
  });
  constructButton.addEventListener("click", () => {
    fieldTool.cancel();
    roadTool.cancel();
  });
  const settlementHud = createSettlementHud();
  const villagers = createVillagerInspector(map, camera, population, renderer.villagers, site => {
    roadTool.cancel();
    fieldTool.cancel();
    buildMenu.cancel();
    fields.select(null);
    buildings.select(site);
  });

  // Game session: founding, saving and the controls in the header.
  const gameControls = document.getElementById("game-controls");
  const toast = document.getElementById("game-toast");
  let toastTimer = 0;
  function say(text) {
    toast.textContent = text;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.hidden = true; }, 4000);
  }
  const founding = createFounding({map, camera, hud, renderer, buildings, roadManager, population, buildMenu,
    onFounded() {
      gameControls.hidden = false;
      needsRender = true;
    },
    onSettled() {
      say("The Builders’ Workshop is open. Its builders will raise everything you place next.");
      needsRender = true;
    },
  });
  let slot = null;
  const hamletName = () => founding.village?.name ?? population.villages[0]?.name ?? "Hamlet";
  function saveGame(id, name) {
    if (!founding.running) return false;
    const data = serializeGame({calendar, buildings, fields, roadManager, population, baseline, founding: founding.save(), camera});
    const people = population.villages.reduce((n, v) => n + v.residents.length, 0);
    try {
      writeSave({id, name, savedAt: new Date().toISOString(), data,
        summary: `${calendar.period.name} ${calendar.year} · ${people} villager${people === 1 ? "" : "s"}`});
      return true;
    } catch (error) {
      console.warn("Saving failed.", error);
      say("The game could not be saved. Browser storage may be full or disabled.");
      return false;
    }
  }
  document.getElementById("game-save").addEventListener("click", () => {
    slot ??= globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36);
    if (saveGame(slot, hamletName())) say("Game saved.");
  });
  document.getElementById("game-menu").addEventListener("click", () => {
    if (confirm("Return to the main menu? Unsaved progress since your last save will be lost.")) location.reload();
  });

  function beginNewGame() {
    title.hide();
    subregionToggle.checked = true;
    founding.begin();
    needsRender = true;
  }
  function loadGame(entry) {
    try {
      const problems = applyGame(entry.data, {calendar, buildings, fields, roadManager, population, baseline});
      const home = population.villages.find(v => v.square) ?? population.villages[0];
      founding.restore(entry.data.founding, home);
      const {x, y, zoom} = entry.data.camera ?? {};
      if ([x, y, zoom].every(Number.isFinite)) {
        camera.flyTo(x, y, zoom);
        camera.snapToTarget();
      }
      slot = entry.id === "autosave" ? null : entry.id;
      schedule = new FrameSchedule();
      lastTick = undefined;
      lastMonth = calendar.month;
      title.hide();
      gameControls.hidden = false;
      say(problems.length ? `Loaded with ${problems.length} issue(s): ${problems[0]}` : "Game loaded.");
      if (problems.length) console.warn("Load issues:", problems);
    } catch (error) {
      console.error(error);
      if (chooseFirst) title.returnToMenu();
      title.status("That save could not be loaded: " + error.message);
      return;
    }
    needsRender = true;
  }

  const controls = bindCameraControls(camera, map, hud, (x, y) => {
    // Demolish is a shared tool: remove buildings and fields before checking roads.
    if (map.classList.contains("demolishing-road")) {
      const [u, v] = unproject(...camera.worldAt(x, y));
      const building = buildings.buildingAt(u, v);
      if (building) {
        buildings.demolish(building);
        document.getElementById("road-demolish-status").textContent = "Building demolished.";
        return;
      }
      const field = fields.fieldAt(u, v);
      if (field) {
        fields.demolish(field);
        document.getElementById("road-demolish-status").textContent = "Field demolished.";
        return;
      }
    }
    if (founding.pickAt(x, y)) return;
    if (roadTool.placeAt(x, y) || buildMenu.placeAt(x, y)) return;
    if (villagers.click(x,y)) return;
    const world = camera.worldAt(x, y);
    const subregion = canVisitSubregions() ? renderer.subregionAt(...world) : null;
    if (subregion?.point) {
      buildings.select(null);
      fields.select(null);
      hud.visitSubregion(subregion);
      return;
    }
    const building = renderer.buildingAt(...world);
    buildings.select(building);
    if (building) fields.select(null);
    else fieldTool.selectAt(x, y);
  });

  let needsRender = true;
  const opacityAt = zoom => fade(clamp((zoom - TERRAIN_FADE_START) / (TERRAIN_FADE_END - TERRAIN_FADE_START), 0, 1));

  function resize() {
    camera.resize(map.clientWidth, map.clientHeight);
    renderer.resize(camera.width, camera.height);
    clouds.resize(camera.width, camera.height);
    contours.resize(camera.width, camera.height);
    navigation.resize();
    fieldTool.resize(camera.width, camera.height);
    roadTool.resize(camera.width, camera.height);
    weatherEffects.resize(camera.width, camera.height);
    needsRender = true;
  }
  window.addEventListener("resize", resize);
  resize();
  // The start page sits over the whole atlas. A URL that names a place
  // still opens there, for testing.
  const requestedPlace = query.get("place");
  if (!(requestedPlace && hud.focusPlace(requestedPlace))) camera.fitIsland();
  camera.snapToTarget();
  const zoom = Number(query.get("zoom"));
  if (requestedPlace && Number.isFinite(zoom) && zoom > 0) {
    camera.flyTo(camera.x, camera.y, zoom);
    camera.snapToTarget();
  }
  let detailOpacity = opacityAt(camera.zoom);

  let schedule = new FrameSchedule();
  let lastTick, local, air, recipe, seasonKey, hudDay, hudSpeed, hudWeather;
  let inputDirty = true;
  let wasPaused = false;
  const invalidateInput = () => { inputDirty = true; };
  for (const type of ["click", "input", "change", "keydown", "keyup", "close", "focusin"]) {
    document.addEventListener(type, invalidateInput, true);
  }
  let lastFrame = performance.now();
  let wasAnimating = false;
  let streaming = false;
  let previousSeason = "";
  let lastMonth = calendar.month;
  if(profiling)setSceneReader(()=>({
    terrainMs,x:camera.x,y:camera.y,zoom:camera.zoom,speed:calendar.speed,tick:calendar.tick,running:founding.running,
    population:population.villages.reduce((n,v)=>n+v.residents.length,0),
    weather:weather.sample(...unproject(camera.x,camera.y)).type,
    viewport:[camera.width,camera.height],dpr:window.devicePixelRatio,
    ...renderer.diagnostics(camera)
  }));
  function frame(now) {
    if (document.hidden) {
      lastFrame = now;
      requestAnimationFrame(frame);
      return;
    }
    beginFrame(now);
    const elapsed = Math.max(0, (now - lastFrame) / 1000);
    const dt = clamp(elapsed, .001, .25);
    lastFrame = now;

    // Time stands still on the start page and until the hamlet is founded.
    const running = founding.running && !villagers.paused && !fieldTool.editing;
    const paused = !calendar.speed || (founding.running && !running);
    const pauseChanged = paused !== wasPaused;
    wasPaused = paused;
    if (profiling) measure("Simulation: calendar", () => schedule.advance(calendar, elapsed, running));
    else schedule.advance(calendar, elapsed, running);
    const progressed = calendar.tick !== lastTick;
    if (progressed) {
      const days = calendar.tick - (lastTick ?? calendar.tick);
      lastTick = calendar.tick;
      weather.update(lastTick, calendar.month);
      measure("Simulation: villagers", () => population.advance(lastTick));
      if (days > 0) population.trade.update(population.villages.flatMap(v=>v.sites), lastTick, days);
      if (founding.running && calendar.month !== lastMonth) saveGame("autosave", "Autosave · " + hamletName());
      lastMonth = calendar.month;
      recipe = seasonalLayers(calendar);
      seasonKey = recipe.map(({style, alpha}) => style + "/" + alpha).join(",");
    }
    const moved = controls.step(dt);
    if (moved) {
      buildMenu.update();
    }
    if (moved || pointerChanged || needsRender) founding.refresh(pointer);
    const buildingOverlayChanged = renderer.buildingOverlayChanged(buildMenu.placement);
    const targetOpacity = opacityAt(camera.zoom);
    const blend = 1 - Math.exp(-dt * 9.8);
    const nextOpacity = camera.reducedMotion ? targetOpacity : approach(detailOpacity, targetOpacity, blend, .008);
    const inspect = schedule.inspect(now, running && !paused,
      moved || pointerChanged || inputDirty || pauseChanged || buildingOverlayChanged || needsRender);
    const checkFields = progressed || moved || inputDirty || renderer.terrainDirty || needsRender
      || nextOpacity !== detailOpacity || fieldTool.editing || buildingOverlayChanged || pauseChanged;
    inputDirty = false;
    const fieldsChanged = checkFields && measure("Terrain: fields", () => renderer.updateFields(camera, recipe, nextOpacity));
    const animate = camera.zoom >= 3 && !camera.reducedMotion;
    let redraw = pauseChanged || needsRender || moved || fieldsChanged || buildingOverlayChanged || seasonKey !== previousSeason
      || nextOpacity !== detailOpacity || animate !== wasAnimating;
    const villagersChanged = measure("Renderer: villagers",()=>renderer.villagers.update(population, camera, calendar.tick, moved || needsRender));
    if (redraw || streaming) {
      detailOpacity = nextOpacity;
      const { count, pending, tier, unchanged } = measure("Renderer: map and buildings", () =>
        renderer.draw(camera, detailOpacity, moved, recipe, buildMenu.placement, subregionToggle.checked, !redraw));
      redraw = !unchanged;
      if (redraw) {
        if (map.dataset.lod !== String(tier)) map.dataset.lod = String(tier);
        hud.update(count, detailOpacity, renderer.realm, subregionToggle.checked ? renderer.subregion : null, subregionToggle.checked);
      }
      // A partial terrain paint needs another draw, not a new camera
      // or input event for every villager, inspector and tool.
      streaming = pending;
      needsRender = false;
    }
    if (redraw || pointerChanged) {
      const hit = pointer && canVisitSubregions() ? renderer.subregionAt(...camera.worldAt(...pointer)) : null;
      const highlight = hit?.point ? hit : null;
      if (redraw || hovered !== highlight) {
        hovered = highlight;
        map.classList.toggle("visiting-subregion", Boolean(highlight));
        renderer.drawBorders(camera, subregionToggle.checked, highlight);
      }
      pointerChanged = false;
    }
    if (progressed || moved || redraw) {
      local = weather.sample(...unproject(camera.x, camera.y));
      air = atmosphere(calendar.month, calendar.monthProgress, local);
    }
    const day = Math.floor(calendar.tick);
    if (day !== hudDay || calendar.speed !== hudSpeed || local.type !== hudWeather) {
      calendarHUD.update(local);
      hudDay = day;
      hudSpeed = calendar.speed;
      hudWeather = local.type;
    }
    measure("Overlay: weather", () => weatherEffects.draw(local, now, dt, !paused && !camera.reducedMotion, air.wind));
    measure("Renderer: animation", () => renderer.present(camera, now, animate, redraw || villagersChanged, local, paused, moved));
    measure("Overlay: clouds", () => clouds.draw(camera, now, moved || pauseChanged, paused, air));
    measure("Overlay: contours", () => contours.draw(camera, now, moved));
    drawBoats(population.villages, camera, calendar.tick, paused ? 0 : dt, detailOpacity);
    measure("Overlay: navigation", () => navigation.draw(pointer));
    measure("UI: tools and inspectors",()=>{
      fieldTool.draw(now, moved, renderer.fieldLod);
      roadTool.draw(moved);
      if (!inspect) return;
      inspector.update(camera, renderer.fieldLod);
      buildingInspector.update();
      settlementHud.update(villagers.update(founding.village));
    });
    wasAnimating = animate;
    previousSeason = seasonKey;
    endFrame();
    requestAnimationFrame(frame);
  }

  document.addEventListener("visibilitychange", () => { lastFrame = performance.now(); needsRender = true; });
  frame(lastFrame);
  notice.hidden = true;
  if (chooseFirst) {
    if (choice) loadGame(choice);
    else beginNewGame();
  } else {
    title.ready();
    title.onChoice({onNew: beginNewGame, onLoad: loadGame});
  }

  // Paint a playable map before doing optional historical boundary work.
  requestAnimationFrame(() => setTimeout(async () => {
    try {
      const labels = await renderer.loadSubregions(await subregionData);
      hud.addSubregionLabels(labels);
      subregionToggle.disabled = !labels.length;
      needsRender = true;
    } catch (error) {
      console.warn("Historic districts could not be prepared.", error);
    }
    subregionStatus.textContent = subregionToggle.disabled ? " (unavailable)" : "";
    founding.districtsLoaded();
  }, 0));
}

title = createTitleScreen();
start().catch(error => {
  console.error(error);
  notice.textContent = "The atlas could not open in this browser.";
  title.status("The atlas could not open in this browser.");
});
