import {TextureBudget, TextureCache} from "./texture-budget.js";
import {chunkStats} from "../performance-stats.js";
import {measure} from "../performance-timings.js";
import { buildingLOD } from "../systems/BuildingRenderer.js";
import { makeRoadNetwork } from "../world/roads.js";
import { ChunkManager } from "../ChunkManager.js";
import { ATLAS_TILE_SIZE, MAP_WIDTH, MAP_HEIGHT, TILE_HEIGHT, TILE_WIDTH } from "../config.js";
import { unproject } from "../world/grid.js";
import { makeShoreline } from "../world/shoreline.js";
import { makeWaterProbe } from "../world/navigable-water.js";
import { surveyRivers } from "../world/river-navigation.js";
import { makeRapids } from "./rapids.js";
import { riverNameAnchors } from "../world/river-names.js";
import { OPEN_WATER } from "../world/water-material.js";
import { places, legacyPlaces } from "../world/geography.js";
import { REALMS, buildRealmMap, makeRealmOverlay, realmBorders, realmIndexAt, realmAtPosition } from "../world/realms.js";
import { fieldCorners } from "../systems/FieldManager.js";
import { makeAmbientMotion } from "./ambient-motion.js";
import { makeSeasonalAtlas } from "./seasonal.js";
import { buildSubregions } from "../world/subregions.js";
import { makeRealmBorders } from "./realm-borders.js";
import { makeWaterways } from "./waterways.js";
import { makeAtlasCanvas } from "./atlas.js";
import { applyPaletteGrade } from "./palette-grade.js";

export async function createMapRenderer(map, terrain, fieldManager, buildingManager, roadManager, legacy = false) {
  const pixi = await import("../../vendor/pixi.min.mjs");
  let app = new pixi.Application();
  const memory = new TextureBudget();
  const options = {
    preference: ["webgl", "canvas"],
    autoStart: false,
    antialias: false,
    autoDensity: true,
    resolution: Math.min(window.devicePixelRatio || 1, memory.profile.dpr),
    failIfMajorPerformanceCaveat: true,
    background: OPEN_WATER.reduce((rgb, channel) => (rgb << 8) | channel, 0),
  };
  try {
    await app.init(options);
  } catch (error) {
    console.warn("Switching to Canvas rendering.", error);
    app.renderer?.destroy();
    app = new pixi.Application();
    await app.init({...options, preference: "canvas"});
  }

  // Grade the surrounding ocean with the atlas so its edges disappear.
  const ocean = app.stage.addChild(new pixi.Sprite(pixi.Texture.WHITE));
  ocean.tint = options.background;
  ocean.width = app.screen.width;
  ocean.height = app.screen.height;
  const world = new pixi.Container();
  app.stage.addChild(world);
  map.appendChild(app.canvas);
  app.canvas.setAttribute("aria-hidden", "true");
  // Step 6: one colour grade over the atlas, ground, fields and buildings.
  // The filter area is in screen pixels. On the scaled world Pixi can clip
  // the entire island out of that area at overview zoom.
  applyPaletteGrade(pixi, app, app.stage);

  const shoreline = makeShoreline(terrain);
  const waterways = makeWaterways(terrain, shoreline);
  const riverNames = riverNameAnchors(terrain, waterways, shoreline);
  const survey = surveyRivers(terrain, waterways, riverNames);
  const rapids = makeRapids(survey.rapids, waterways);
  const roads = makeRoadNetwork(terrain, waterways, legacy);
  const atlas = new pixi.Container();
  const atlasSprite = new pixi.Sprite(pixi.Texture.from(makeAtlasCanvas(terrain, shoreline, rapids), true));
  atlasSprite.width = MAP_WIDTH * ATLAS_TILE_SIZE;
  atlasSprite.height = MAP_HEIGHT * ATLAS_TILE_SIZE;
  memory.track(atlasSprite.texture);
  atlas.addChild(atlasSprite);
  const xScale = TILE_WIDTH / (2 * ATLAS_TILE_SIZE);
  const yScale = TILE_HEIGHT / (2 * ATLAS_TILE_SIZE);
  atlas.setFromMatrix(new pixi.Matrix(xScale, yScale, -xScale, yScale));
  world.addChild(atlas);
  const detail = world.addChild(new pixi.Container());
  const chunks = new ChunkManager(pixi, detail, terrain, shoreline, roads, fieldManager, buildingManager, roadManager, waterways, rapids, memory);
  // Harbour works need to know where the water is navigable and how deep.
  buildingManager.setWaterProbe(makeWaterProbe(terrain, waterways, survey.routes));
  // The building renderer's container is the last thing ChunkManager adds.
  const structureLayer = detail.children.at(-1);

  // Realms: only the current realm keeps its full atlas colours.
  buildRealmMap(terrain, waterways, shoreline);
  let subregions;
  let currentSubregion = null;
  const home = (legacy ? legacyPlaces : places).find(place => place.id === "winchester");
  let currentRealm = Math.max(0, realmIndexAt(...unproject(home.x, home.y)));
  const overlays = new TextureCache(memory, 4);
  let displayedRealm = -1;
  const realmSprite = new pixi.Sprite();
  realmSprite.width = atlasSprite.width;
  realmSprite.height = atlasSprite.height;
  atlas.addChild(realmSprite);
  function showRealm(index) {
    const {texture} = overlays.acquire(index, () => ({
      texture: pixi.Texture.from(makeRealmOverlay(terrain, index), true)
    }));
    if (displayedRealm >= 0) memory.release(realmSprite.texture);
    realmSprite.texture = texture;
    overlays.trim();
    realmSprite.width = atlasSprite.width;
    realmSprite.height = atlasSprite.height;
  }


  // In the atlas view, settlements collapse to faint inked outlines.
  const townOutlines = world.addChild(new pixi.Graphics());
  let outlineKey = "";
  function drawTownOutlines(zoom) {
    const width = 1.15 / zoom;
    const key = width.toFixed(1) + "/" + buildingManager.buildings.length;
    if (key === outlineKey) return;
    outlineKey = key;
    townOutlines.clear();
    for (const building of buildingManager.buildings)
      townOutlines.poly(fieldCorners(building).flat()).stroke({color: 0x3b3226, width: width * .7, alpha: .4});
  }

  const matrix = new pixi.Matrix();
  const motion = makeAmbientMotion(map, chunks);
  const borders = makeRealmBorders(map, realmBorders, roadManager);
  const atlasSeasons = new Map();
  let atlasOrder = "";
  function drawAtlasSeasons(recipe, allowPaint) {
    for (const [style, sprite] of atlasSeasons) {
      if (recipe.some(entry => entry.style === style && entry.alpha > 0)) continue;
      if (sprite.visible) memory.release(sprite.texture);
      sprite.visible = false;
      if (atlas.visible) memory.evict(sprite.texture);
    }
    if (!atlas.visible) return;
    for (const {style, alpha} of recipe) {
      if (!(alpha > 0)) continue;
      let sprite = atlasSeasons.get(style);
      if (!sprite) {
        // A transient gap while panning must not trigger a full atlas repaint.
        if (!allowPaint) continue;
        atlasOrder = "";
        sprite = new pixi.Sprite(pixi.Texture.from(makeSeasonalAtlas(terrain, style), true));
        sprite.width = atlasSprite.width;
        sprite.height = atlasSprite.height;
        atlas.addChild(sprite);
        atlasSeasons.set(style, sprite);
        memory.track(sprite.texture, () => {
          atlasOrder = "";
          atlasSeasons.delete(style);
          atlas.removeChild(sprite);
          sprite.destroy({texture: true, textureSource: true});
        });
      } else if (!sprite.visible) memory.retain(sprite.texture);
      sprite.alpha = alpha;
      sprite.visible = true;
    }
    const order = recipe.filter(entry => entry.alpha > 0).map(entry => entry.style).join("/");
    if (order !== atlasOrder) {
      for (const {style} of recipe) {
        const sprite = atlasSeasons.get(style);
        if (sprite?.visible) atlas.setChildIndex(sprite, atlas.children.length - 1);
      }
      atlas.setChildIndex(realmSprite, atlas.children.length - 1);
      atlasOrder = order;
    }
  }

  function animateBuildings(camera, now) {
    return buildingLOD(camera.zoom) === 0 && !camera.reducedMotion && !document.hidden
      && chunks.structures.animate(now);
  }

  let pending=false, renders=0;
  return {
    diagnostics(camera){
      return {...chunkStats(chunks),...memory.stats(),renders,pending:pending||chunks.villagers.planning,tier:Number(map.dataset.lod??-1),
        backend:app.renderer.name??app.renderer.constructor.name,
        buildings:structureLayer.visible?chunks.structures.visibleCount():0,
        villagers:structureLayer.visible?chunks.villagers.visibleCount(camera):0};
    },
    roads,
    waterways,
    riverNames,
    navigationRoutes: survey.routes,
    async loadSubregions(data) {
      subregions = await buildSubregions(data, terrain, waterways, shoreline);
      borders.setSubregions(subregions.borders);
      return subregions.labels;
    },
    get subregion() { return currentSubregion; },
    subregionAt(x, y) { return subregions?.find(x, y); },
    drawBorders: borders.draw,
    get realm() { return REALMS[currentRealm]; },
    get fieldLod() { return chunks.fieldRenderer.lod; },
    buildingOverlayChanged: placement => chunks.structures.changed(placement),
    buildingAt(x, y) {
      return chunks.structures.pick(x, y, ...unproject(x, y));
    },
    updateFields(camera, recipe, opacity) {
      return chunks.updateFields(camera, recipe, opacity);
    },
    resize(width, height) {
      app.renderer.resize(width, height);
      ocean.width = width;
      ocean.height = height;
      motion.resize(width, height);
    },
    villagers: chunks.villagers,
    get terrainDirty() { return chunks.fieldTerrainDirty; },
    // All layers share one Pixi submission, including animated effects.
    present(camera, now, active, changed, weather, paused, moving) {
      const effects = !paused && animateBuildings(camera, now);
      if (changed || effects) {
        measure("Renderer: Pixi render", () => app.render());
        renders++;
      }
      measure("Overlay: vegetation and water", () => motion.draw(camera, now, active, weather, paused, moving));
    },
    draw(camera, detailOpacity, moving, recipe, placement, showSubregions, streamOnly) {
      const [a, b, c, d] = camera.projection;
      const [x, y] = camera.screenAt(0, 0);
      matrix.set(a * camera.zoom, b * camera.zoom, c * camera.zoom, d * camera.zoom, x, y);
      world.setFromMatrix(matrix);
      const here = realmAtPosition(camera.x, camera.y);
      if (here >= 0) currentRealm = here;
      currentSubregion = showSubregions && here >= 0 ? subregions?.find(camera.x, camera.y) : null;
      if (detailOpacity < 1 && displayedRealm !== currentRealm) {
        showRealm(currentRealm);
        displayedRealm = currentRealm;
      }
      const result = measure("Map: terrain chunks",()=>chunks.draw(camera, detailOpacity, recipe, moving, streamOnly));
      pending=result.pending;
      if (result.unchanged) return result;
      atlas.visible = detailOpacity < 1 || result.basePending;
      drawAtlasSeasons(atlas.visible ? recipe : [], detailOpacity < 1);
      realmSprite.alpha = 1 - detailOpacity;
      structureLayer.alpha = detailOpacity;
      structureLayer.visible = detailOpacity > .01;
      townOutlines.alpha = 1 - detailOpacity;
      townOutlines.visible = detailOpacity < .99;
      if (townOutlines.visible) drawTownOutlines(camera.zoom);
      const snow = recipe.find(({style}) => style === "winter")?.alpha ?? 0;
      const fieldLod = String(chunks.fieldRenderer.lod);
      if (map.dataset.fieldLod !== fieldLod) map.dataset.fieldLod = fieldLod;
      const buildingLod = String(measure("Map: buildings",()=>chunks.structures.draw(camera, snow, placement)));
      if (map.dataset.buildingLod !== buildingLod) map.dataset.buildingLod = buildingLod;
      memory.trim();
      motion.refresh(result.tier);
      return result;
    },
  };
}
