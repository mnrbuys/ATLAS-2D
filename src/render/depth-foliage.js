import { TILE_HEIGHT, unproject } from "../world/grid.js";
import { foliageStyle, paintFoliage } from "./foliage-sprites.js";
import { TextureBudget, TextureCache } from "./texture-budget.js";

export function foliageDepth(x, y, buildings) {
  const [u,v] = unproject(x,y);
  let depth = y * 200 / TILE_HEIGHT;
  for (const b of buildings) {
    const pastU = u >= b.u1 && v >= b.v0 && v <= b.v1;
    const pastV = v >= b.v1 && u >= b.u0 && u <= b.u1;
    if (pastU || pastV) depth = Math.max(depth,(b.u1+b.v1)*100 + .001);
  }
  return depth;
}

export function makeDepthFoliage(pixi, layer, memory = new TextureBudget()) {
  const views = new Map(), textures = new TextureCache(memory, 128);
  function textureKey(plant, detail, season) {
    return [plant.species,plant.variant,detail,foliageStyle(plant.species,season)].join("/");
  }
  function acquire(plant, detail, season, key) {
    return textures.acquire(key, () => {
      const {species,variant} = plant, style = foliageStyle(species,season);
      const canvas = document.createElement("canvas"), resolution = detail ? 2 : 1;
      canvas.width = 96 * resolution;
      canvas.height = 104 * resolution;
      const context = canvas.getContext("2d");
      context.scale(resolution,resolution);
      paintFoliage(context,{x:48,y:93,size:96,species,variant,season:style},detail);
      return {texture:pixi.Texture.from(canvas,true)};
    }).texture;
  }
  function release(sprite) {
    if (sprite.foliageKey === undefined) return;
    const old = sprite.texture;
    sprite.texture = pixi.Texture.EMPTY;
    sprite.foliageKey = undefined;
    memory.release(old);
  }
  return (layers, tier, opacity, bounds, seasons, recipe, buildings) => {
    const [left,top,right,bottom] = bounds;
    const wanted = new Set(), seasonPlants = new Map();
    const idOf = ({x,y}) => `${x}/${y}`;
    for (const {style,alpha} of recipe) {
      if (alpha <= 0) continue;
      const active = seasons.get(style)?.layers[tier]?.active;
      const ids = new Set();
      for (const chunk of active?.values() ?? []) {
        for (const plant of chunk.plants ?? []) if (plant.depthSorted) ids.add(idOf(plant));
      }
      seasonPlants.set(style,ids);
    }
    for (let i=tier; i>=0; i--) for (const chunk of layers[i].active.values()) {
      for (const plant of chunk.plants ?? []) {
        if (!plant.depthSorted) continue;
        const {x,y,size} = plant;
        if (x+size*.5<left || x-size*.5>right || y+size*.12<top || y-size>bottom) continue;
        const id = idOf(plant);
        if (wanted.has(id)) continue;
        wanted.add(id);
        let entry = views.get(id);
        if (!entry) {
          const group = new pixi.Container();
          group.position.set(x-size*.5,y-size*93/96);
          layer.addChild(group);
          entry = {group,sprites:[]};
          views.set(id,entry);
        }
        entry.group.zIndex = foliageDepth(x,y,buildings);
        entry.group.alpha = opacity;
        const styles = [{style:"",alpha:1}, ...recipe.filter(({style,alpha}) =>
          alpha>0 && i===tier && seasonPlants.get(style)?.has(id))];
        for (const [j,{style,alpha}] of styles.entries()) {
          const key = textureKey(plant,i===2,style);
          let sprite = entry.sprites[j];
          if (!sprite) {
            sprite = new pixi.Sprite(pixi.Texture.EMPTY);
            entry.group.addChild(sprite);
            entry.sprites[j] = sprite;
          }
          if (sprite.foliageKey !== key) {
            release(sprite);
            sprite.texture = acquire(plant,i===2,style,key);
            sprite.foliageKey = key;
          }
          sprite.width = size;
          sprite.height = size*104/96;
          sprite.alpha = alpha;
          sprite.visible = true;
        }
        for (let j=styles.length;j<entry.sprites.length;j++) {
          const sprite = entry.sprites[j];
          sprite.visible = false;
          release(sprite);
        }
      }
    }
    for (const [id,{group,sprites}] of views) if (!wanted.has(id)) {
      for (const sprite of sprites) release(sprite);
      group.destroy({children:true});
      views.delete(id);
    }
    textures.trim();
  };
}

