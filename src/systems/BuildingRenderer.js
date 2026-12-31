import {paintGlow, paintEmbers} from "../render/firelight.js";
import {TextureBudget, TextureCache} from "../render/texture-budget.js";
import { makeSchoolSurface } from "../render/school-art.js";
import { housePainter, makeConstructionSurface, makeBuildersWorkshopSurface } from "../render/construction-art.js";
import { DIAGONAL_FRAME, PLACEMENT_CELL_SIZE, project, terrainDetailTier, withGroundFrame } from "../world/grid.js";
import { fieldCorners } from "./FieldManager.js";
import { cargoLayout } from "../render/cargo-yard.js";
import { isHarbourWarehouse } from "./ResourceEconomy.js";
import { BUILDINGS, buildingFootprint, constructionPhase, buildingModelSize, buildingOrigin, entranceSegment } from "./BuildingManager.js";
import { boatModel, heave, paintBoat } from "../render/boat-art.js";
import { makeBuildingSurface, structureSurface } from "../render/building-art.js";
import { isChurch, paintPlacedBuilding, placedArtBounds } from "../render/building-scale.js";
import { hovelAppearance } from "../render/hovel-art.js";
import { makeChurchSurface } from "../render/parish-church-art.js";
import { makeFarmhouseSurface } from "../render/farmhouse-art.js";
import { makeSmallFarmhouseSurface } from "../render/small-farmhouse-art.js";
import { makeGranarySurface } from "../render/granary-art.js";
import { makeBarnSurface } from "../render/barn-art.js";
import { makeWatermillSurface, paintMillWheel } from "../render/watermill-art.js";
import { makeWindmillSurface, paintSails } from "../render/windmill-art.js";
import { makeBakerySurface } from "../render/bakery-art.js";
import { makeMalthouseSurface, makeBrewhouseSurface } from "../render/brewing-art.js";
import { makeTradeSurface, TRADE_TYPES } from "../render/trade-art.js";
import { makeSaltHouseSurface } from "../render/salt-house-art.js";
import { makeStorehouseSurface, makeSmallStorehouseSurface } from "../render/storehouse-art.js";
import { makeMasonSurface } from "../render/mason-art.js";
import { makeBloomerySurface, makePottersSurface } from "../render/kiln-works-art.js";
import { makeBlacksmithSurface } from "../render/smithy-art.js";
import { makeTavernSurface } from "../render/tavern-art.js";
import { makeMarketHallSurface } from "../render/market-hall-art.js";
import { makeHuntersLodgeSurface } from "../render/hunters-lodge-art.js";
import { makeFisherySurface } from "../render/fishery-art.js";
import { makeSawyerSurface } from "../render/sawyer-art.js";
import { makeFirewoodYardSurface } from "../render/firewood-yard-art.js";
import { makeHarbourSurface } from "../render/harbour-art.js";
import { HARBOUR_TYPES, QUAY, isHarbourStructure } from "./harbour.js";
import { addBuildingGreenery } from "../render/building-greenery.js";
import { isPasture, makePastureSurface, pastureGates, pastureRoadRevision } from "../render/pasture-art.js";
import { addEntrancePath } from "../render/entrance-path.js";
import { architectureFor, constructionVisualStage, nextConditionTick } from "../render/architecture.js";
const intersects=([l,t,r,b],[left,top,right,bottom])=>r>=left&&l<=right&&b>=top&&t<=bottom;
export const siteSeed=({u0,v0})=>Math.imul(Math.round(u0/PLACEMENT_CELL_SIZE),73856093)^Math.imul(Math.round(v0/PLACEMENT_CELL_SIZE),19349663);
const seeded=type=>['joiners-workshop','quarry','clay-pit','firewood-yard','sawyer-yard','school','farmhouse','small-farmhouse','granary','small-granary','barn','water-mill','windmill','bakery','malthouse','brew-house','storehouse','small-storehouse','harbour-warehouse','small-harbour-warehouse','mason','bloomery','potters-workshop','blacksmith','tavern',...TRADE_TYPES,...HARBOUR_TYPES].includes(type)||isChurch(type);
const plantingSeed=site=>{const seed=siteSeed(site);return (seed^(seed>>>16))&31;};
// The salt house, storehouses, mason, bloomery, potter, blacksmith, tavern,
// market hall, hunter's lodge and fishery have their own painters; they
// override the generic painters, so they must come after the TRADE_TYPES spread.
const painters={school:makeSchoolSurface,"builders-workshop":makeBuildersWorkshopSurface,farmhouse:makeFarmhouseSurface,'small-farmhouse':makeSmallFarmhouseSurface,granary:makeGranarySurface,'small-granary':makeGranarySurface,barn:makeBarnSurface,'water-mill':makeWatermillSurface,windmill:makeWindmillSurface,bakery:makeBakerySurface,malthouse:makeMalthouseSurface,'brew-house':makeBrewhouseSurface,
  ...Object.fromEntries(TRADE_TYPES.map(type=>[type,makeTradeSurface])),'salt-house':makeSaltHouseSurface,
  'harbour-warehouse':makeStorehouseSurface,'small-harbour-warehouse':makeSmallStorehouseSurface,
  storehouse:makeStorehouseSurface,'small-storehouse':makeSmallStorehouseSurface,mason:makeMasonSurface,
  bloomery:makeBloomerySurface,'potters-workshop':makePottersSurface,blacksmith:makeBlacksmithSurface,tavern:makeTavernSurface,
  'trade-house':makeMarketHallSurface,'hunters-lodge':makeHuntersLodgeSurface,fishery:makeFisherySurface,'sawyer-yard':makeSawyerSurface,'firewood-yard':makeFirewoodYardSurface,
  ...Object.fromEntries(HARBOUR_TYPES.map(type=>[type,makeHarbourSurface]))};
function painterFor(type) {
  if (BUILDINGS[type]?.beds) return housePainter(type);
  if (isChurch(type)) return makeChurchSurface;
  return painters[type] ?? (isPasture(type) ? makePastureSurface : makeBuildingSurface);
}

// Render the completed model without a Pixi texture, then discard the large
// working surface. Crop transparent painter margins before fitting the icon.
export function paintThumbnail(type, canvas) {
  const site={type,rotation:0,...buildingFootprint(type,0,0,0),waterEdge:1,wet:true,stage:0,cell:[0,0]};
  const seed=siteSeed(site);
  site.appearanceSeed=hovelAppearance(seed);
  site.architectureStyle=architectureFor(site,null,0,true);
  const {canvas:source}=paintPlacedBuilding(painterFor(type),site,false,0,seed,true);
  const {width:w,height:h}=source;
  const rgba=source.getContext("2d").getImageData(0,0,w,h).data;
  let l=w,r=0,t=h,b=0;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    if(rgba[4*(y*w+x)+3]<45)continue;
    l=Math.min(x,l);r=Math.max(x,r);t=Math.min(t,y);b=Math.max(b,y);
  }
  if(l>r)return;
  const sw=r-l+1,sh=b-t+1;
  const scale=Math.min((canvas.width-8)/sw,(canvas.height-8)/sh);
  const ctx=canvas.getContext("2d");
  ctx.imageSmoothingQuality="high";
  ctx.drawImage(source,l,t,sw,sh,(canvas.width-sw*scale)/2,(canvas.height-sh*scale)/2,sw*scale,sh*scale);
}

const previewSensitive=type=>type==='water-mill'||type==='windmill'||type==='fishery';
// Open sites with no door of their own. Waterfront decks meet roads at their
// landward edge directly, so they get no gravel entrance path either.
const NO_PATH=new Set(['fish-pond','cow-pasture','sheep-pasture','horse-pasture',...HARBOUR_TYPES]);
// Diagonal sites sort by their front-most corner, not their bounding box.
const depth=site=>site.poly?Math.max(...site.poly.map(([u,v])=>u+v)):site.u1+site.v1;
// Wood smoke: a thin, soft column that leaves the chimney dark and sooty,
// thins and greys as it rises, and leans and wavers on the breeze. Each puff
// is a loose cluster of faint overlapping blobs rather than one solid ball.
const SMOKE_PUFFS=10,SMOKE_LOBES=[[0,0,1],[.55,-.25,.72],[-.45,-.4,.66],[.15,.5,.58]];
const mixColor=(a,b,t)=>{const ch=s=>Math.round(((a>>s)&255)+(((b>>s)&255)-((a>>s)&255))*t);return (ch(16)<<16)|(ch(8)<<8)|ch(0);};
function drawSmoke(ink,[x,y],seconds,phase){
  const breeze=.75+.25*Math.sin(seconds*.11+phase*9);
  for(let i=SMOKE_PUFFS-1;i>=0;i--){
    const p=(seconds*.16+phase+i/SMOKE_PUFFS)%1;
    const rise=p*24,lean=breeze*p**1.5*13+Math.sin(seconds*.7+i*2.3+phase*5)*p*1.8;
    const size=.45+p*3.4,fade=Math.min(1,p*7)*(1-p)**1.6;
    const color=mixColor(0x4a4641,0xc4c2ba,Math.min(1,p*1.7));
    const spin=i*1.9+p*1.3;
    for(const [ox,oy,scale] of SMOKE_LOBES){
      const c=Math.cos(spin),s=Math.sin(spin),dx=(ox*c-oy*s)*size,dy=(ox*s+oy*c)*size*.8;
      ink.circle(x+lean+dx,y-rise+dy,size*scale).fill({color,alpha:.2*fade*scale});
    }
  }
}
export function buildingLOD(zoom,previous=2){return 2-terrainDetailTier(zoom,2-previous);}
function drawEffects({active,wheel,light,ink,effects,phase,tender},seconds){
  if(tender){
    tender.sprite.y=effects.tender.y+tender.asset.surface.top+heave(seconds,phase,true);
    active.last=seconds;
    return;
  }
  if(wheel&&effects.windSails){
    wheel.clear();
    paintSails(effects.windSails,seconds*.42+phase*6.28,0,
      (a,b,color,width)=>wheel.moveTo(...a).lineTo(...b).stroke({color,width}),
      (points,color)=>wheel.poly(points.flat()).fill({color}));
  }else if(wheel&&effects.millWheel){
    wheel.clear();
    paintMillWheel(effects.millWheel,seconds*1.1+phase,0,
      (a,b,color,width)=>wheel.moveTo(...a).lineTo(...b).stroke({color,width}),
      (points,color)=>wheel.poly(points.flat()).fill({color}));
  }else if(wheel){
    wheel.clear().circle(0,0,4.5).fill({color:0x5f4831}).stroke({color:0xb69a6a,width:.65});
    for(let i=0;i<8;i++){const angle=i*Math.PI/4+seconds*1.75,x=Math.cos(angle),y=Math.sin(angle);
      wheel.moveTo(0,0).lineTo(x*4.25,y*4.25).stroke({color:0xc4a16a,width:.52});
      wheel.moveTo(x*3.25,y*3.25).lineTo(x*4.75,y*4.75).stroke({color:0x8e6d45,width:1.1});}
    wheel.circle(0,0,.72).fill({color:0xdbc192});
  }
  ink.clear();
  if(effects.smoke)drawSmoke(ink,effects.smoke,seconds,phase);
  if(light)paintEmbers(ink,light,effects.forge,seconds,phase);
  active.last=seconds;
}
export function createBuildingRenderer(pixi,world,manager,memory=new TextureBudget()){
  const selection=new pixi.Graphics(),layer=new pixi.Container({sortableChildren:true}),preview=new pixi.Container(),outline=new pixi.Graphics(),entranceMarker=new pixi.Graphics();
  const guide=new pixi.Graphics(),blocked=new pixi.Graphics();
  preview.addChild(guide,outline,blocked,entranceMarker);world.addChild(selection,layer,preview);
  const animated=new Set(),entries=new Map(),textures=new TextureCache(memory,192);
  const yards=new Map();
  function cargo(site){
    if(!isHarbourWarehouse(site)||site.construction||!site.inventory)return undefined;
    return cargoLayout(site.inventory.output,BUILDINGS[site.type].capacity,site.type==='harbour-warehouse');
  }
  // Only poll visible yards. A change within a stack needs no new texture.
  let yardTick=-Infinity;
  function cargoChanged(){
    if(manager.tick===yardTick)return false;
    yardTick=manager.tick;
    for(const [site,layout] of yards)if(cargo(site)!==layout)return true;
    return false;
  }
  const pasturePlans=new WeakMap();
  let ghost=null,ghostKey="",previousPlacement=null,dirty=true,currentLOD=2,roadRevision=pastureRoadRevision,nextWeather=Infinity;
  manager.addEventListener("selection",()=>{dirty=true;});manager.addEventListener("footprintchange",()=>{dirty=true;});
  manager.addEventListener("appearancechange",()=>{dirty=true;});
  manager.addEventListener("constructionvisualchange",()=>{dirty=true;});
  function gatePlan(rect){
    let plan=pasturePlans.get(rect);
    if(plan?.revision!==pastureRoadRevision){
      const gates=pastureGates({...rect,id:siteSeed(rect)});
      plan={revision:pastureRoadRevision,gates,key:gates.map(({edge,t})=>`${edge}:${t}`).join(',')};
      pasturePlans.set(rect,plan);
    }
    return plan;
  }
  function add(asset,parent){const {surface,texture}=asset,sprite=new pixi.Sprite(texture);
    sprite.position.set(surface.left,surface.top);sprite.width=surface.width;sprite.height=surface.height;parent.addChild(sprite);return sprite;}
  function cached(key,draw){
    return textures.acquire(key,()=>{
      const surface=draw();
      return {surface,texture:pixi.Texture.from(surface.canvas,true)};
    });
  }
  function discard(sprite,asset){sprite.destroy();memory.release(asset.texture);}
  function remove(entry){
    if(entry.effect)animated.delete(entry.effect);
    if(entry.effect?.tender)memory.release(entry.effect.tender.asset.texture);
    memory.release(entry.asset.texture);
    if(entry.snow)memory.release(entry.snow.asset.texture);
    entry.group.destroy({children:true});
  }
  function buildingAsset(site,lod,frozen,plan,previewing=false,loads){
    const {type,rotation,waterEdge,waterDepth,stallCanopy,stallSeed}=site;
    const phase=constructionPhase(site);
    const diagonal=Boolean(site.poly);
    const [width,depthSpan]=buildingModelSize(site);
    const house=BUILDINGS[type]?.beds;
    // Waterfront works paint their own construction stages (piles, part-laid
    // deck) and take no shrubs, which would otherwise land in the water.
    // A quay's deck depends on which neighbours it joins and whether it is wet.
    const harbour=isHarbourStructure(type);
    const visualStage=harbour?phase:constructionVisualStage(site);
    const style=architectureFor(site,manager.terrain,manager.tick,previewing);
    const joins=harbour?site.joins??0:'',wet=harbour?site.wet??true:'';
    const seed=stallSeed??(seeded(type)?siteSeed(site):undefined);
    const greenery=isPasture(type)||harbour||isHarbourWarehouse(site)?null:plantingSeed(site)^((stallSeed??0)&31);
    // The preview and the placed house share one site-based appearance, so
    // what you see while rotating is exactly what gets built.
    const appearanceSeed=house?(site.appearanceSeed??hovelAppearance(siteSeed(site))):undefined;
    const local={type,siteSeed:seed,upgradeTo:site.upgrade?.target,cargo:loads,rotation,waterEdge,u0:0,v0:0,u1:width,v1:depthSpan,appearanceSeed,stallCanopy,architectureStyle:style,
      // Quay planks are laid in world cells so joined quays continue them.
      ...(harbour?{waterDepth,stage:phase,joins,wet,cell:[Math.round(site.u0/PLACEMENT_CELL_SIZE),Math.round(site.v0/PLACEMENT_CELL_SIZE)]}:{})};
    const variant=house?`${appearanceSeed.seed}/${appearanceSeed.variant}/${appearanceSeed.roof}/${appearanceSeed.wall}/${appearanceSeed.timber}/${appearanceSeed.detail}/v3`:seed??plan?.key??'';
    const paint=painterFor(type);
    return cached([type,local.upgradeTo,visualStage,style.key,rotation,waterEdge,waterDepth,joins,wet,local.u1,local.v1,lod,frozen,variant,loads,greenery,stallCanopy,previewSensitive(type)&&previewing,diagonal?'diagonal':'','path'].join('/'),()=>
      // Diagonal sites paint the same model through a 45° ground frame.
      withGroundFrame(diagonal?DIAGONAL_FRAME:null,()=>{
        if(phase&&!harbour)return paintPlacedBuilding(makeConstructionSurface,local,frozen,lod,visualStage);
        const surface=paintPlacedBuilding(paint,local,frozen,lod,seed??plan?.gates,previewing);
        // Muddy gravel from the door to the footprint edge, ready to meet a road.
        if(!plan&&!NO_PATH.has(type))addEntrancePath(surface,local,siteSeed(site),frozen,lod);
        return greenery===null?surface:addBuildingGreenery(surface,local,greenery,frozen,lod);
      }));
  }
  function addEffects(group,effects,phase){
    if(effects.tender){
      const {x,heading}=effects.tender;
      const asset=cached("tender/"+heading,()=>structureSurface([-6,-5,6,4],
        c=>paintBoat(c,boatModel(0,heading),0,true),4));
      const sprite=add(asset,group);
      sprite.x+=x;
      return {active:{last:-Infinity},effects,phase,tender:{asset,sprite}};
    }
    if(!effects.smoke&&!effects.forge&&!effects.wheel)return null;
    const ink=new pixi.Graphics(),wheel=effects.wheel?new pixi.Graphics():null,light=effects.forge?new pixi.Graphics():null;
    if(wheel){
      wheel.position.set(...effects.wheel);
      if(effects.millWheel)wheel.scale.set(effects.millWheel.scale);
      else if(!effects.windSails){wheel.rotation=effects.wheelLean;wheel.scale.x=.74;}
      if(effects.wheelBehind)group.addChildAt(wheel,0);else group.addChild(wheel);
    }
    if(light){paintGlow(light,effects.forge);group.addChild(light);}
    group.addChild(ink);return {active:{last:-Infinity},wheel,light,ink,effects,phase};
  }
  function sync(site,snow,lod){
    const phase=isHarbourStructure(site.type)?constructionPhase(site):constructionVisualStage(site);
    const style=architectureFor(site,manager.terrain,manager.tick);
    const plan=isPasture(site.type)?gatePlan(site):undefined;
    const loads=cargo(site);
    if(loads!==undefined)yards.set(site,loads);
    const assetFor=frozen=>buildingAsset(site,lod,frozen,plan,false,loads);
    let entry=entries.get(site);
    // Repaint a quay when a neighbour is added or removed beside it.
    if(entry?.lod!==lod||entry.type!==site.type||entry.phase!==phase||entry.style!==style.key||entry?.gateKey!==plan?.key||entry.stallCanopy!==site.stallCanopy||entry.loads!==loads||entry.joins!==site.joins){if(entry)remove(entry);const asset=assetFor(false),group=new pixi.Container();
      group.zIndex=depth(site)*100;
      group.position.set(...project(...buildingOrigin(site)));layer.addChild(group);
      entry={asset,group,loads,phase,type:site.type,style:style.key,sprite:add(asset,group),lod,gateKey:plan?.key,stallCanopy:site.stallCanopy,joins:site.joins};entries.set(site,entry);}
    if(snow>0){if(!entry.snow){const asset=assetFor(true),sprite=add(asset,entry.group);
      if(entry.effect)entry.group.setChildIndex(sprite,entry.group.getChildIndex(entry.sprite)+1);entry.snow={asset,sprite};}
      entry.snow.sprite.alpha=snow;
    }else if(entry.snow){discard(entry.snow.sprite,entry.snow.asset);entry.snow=null;}
    if(lod===0&&entry.effect===undefined){entry.effect=addEffects(entry.group,entry.asset.surface.effects,(site.id*.618)%1);
      if(entry.effect){animated.add(entry.effect);drawEffects(entry.effect,0);}}
  }
  function drawFootprint(graphic,rect,color,fillAlpha,width){graphic.clear();if(!rect)return;
    graphic.poly(fieldCorners(rect).flat()).fill({color,alpha:fillAlpha}).stroke({color,width,alpha:.95});}
  function drawPreviewGrid(grid,zoom){
    guide.clear();
    blocked.clear();
    if(!grid)return;
    for(const [a,b] of grid.lines)guide.moveTo(...a).lineTo(...b);
    guide.stroke({color:0xfff2bd,width:.9/zoom,alpha:.65});
    for(const quad of grid.blocked)blocked.poly(quad.flat())
      .fill({color:0xbc2825,alpha:.5}).stroke({color:0xff7569,width:1/zoom,alpha:.85});
  }
  // Berths: a mooring bar just out from the edge a ship lies against, blue
  // when free and amber when a ship holds it. A quay berth spans three cells.
  function drawBerths(graphic,berths,zoom){
    const gap=PLACEMENT_CELL_SIZE*.35;
    for(const {a,b,out,occupant} of berths??[]){
      const color=occupant?0xe0a33a:0x6fb7d6;
      graphic.moveTo(...project(a[0]+out[0]*gap,a[1]+out[1]*gap)).lineTo(...project(b[0]+out[0]*gap,b[1]+out[1]*gap))
        .stroke({color,width:3/zoom,alpha:.9});
    }
  }
  // Entrance marker: the door wall picked out in a bright band, with an arrow
  // on the ground outside it pointing in. Drawn above the ghost so walls and
  // roofs never hide it, and sized in map cells so it scales with the site.
  // Quays are open decks, so they show only the berths they would complete.
  function drawEntrance(placement,zoom){
    entranceMarker.clear();
    const rect=placement?.rect;
    if(!rect)return;
    if(!placement.reason)drawBerths(entranceMarker,placement.berths,zoom);
    const entrance=placement.type!==QUAY&&entranceSegment({...rect,...placement});
    if(!entrance)return;
    const {a,b,mid,out}=entrance,length=Math.hypot(b[0]-a[0],b[1]-a[1])||1;
    const along=[(b[0]-a[0])/length,(b[1]-a[1])/length],cell=PLACEMENT_CELL_SIZE;
    const at=(o,s)=>project(mid[0]+out[0]*o*cell+along[0]*s*cell,mid[1]+out[1]*o*cell+along[1]*s*cell);
    const ink=placement.reason?0xffd0c8:0xfff1a8,edge=placement.reason?0xb4382d:0x2f2a1d;
    entranceMarker.moveTo(...project(...a)).lineTo(...project(...b)).stroke({color:edge,width:6/zoom,alpha:.85});
    entranceMarker.moveTo(...project(...a)).lineTo(...project(...b)).stroke({color:ink,width:3.2/zoom,alpha:1});
    // About half the original size: roughly 1.6 cells long and 1.1 cells across.
    const arrow=[at(.25,0),at(.9,-.55),at(.9,-.2),at(1.65,-.2),at(1.65,.2),at(.9,.2),at(.9,.55)];
    entranceMarker.poly(arrow.flat()).fill({color:ink,alpha:.95}).stroke({color:edge,width:1.1/zoom,alpha:.9});
  }
  return {
    visibleCount:()=>entries.size,
    changed(placement){const changed=dirty||previousPlacement!==placement||roadRevision!==pastureRoadRevision||manager.tick>=nextWeather||cargoChanged();dirty=false;previousPlacement=placement;roadRevision=pastureRoadRevision;return changed;},
    draw(camera,snow,placement){
      const lod=buildingLOD(camera.zoom,currentLOD);currentLOD=lod;
      const bounds=camera.bounds(),visible=new Set();
      yards.clear();
      nextWeather=Infinity;
      for(const building of manager.buildings){if(!intersects(placedArtBounds(building),bounds))continue;visible.add(building);sync(building,snow,lod);nextWeather=Math.min(nextWeather,nextConditionTick(building,manager.tick));}
      for(const [site,entry] of entries){if(visible.has(site))continue;remove(entry);entries.delete(site);}
      const chosen=visible.has(manager.selected)?manager.selected:null;
      drawFootprint(selection,chosen,0xffd263,.15,2/camera.zoom);
      drawBerths(selection,chosen?.berths,camera.zoom);
      const frozen=snow>.60,rect=placement?.rect;
      const plan=rect&&isPasture(placement.type)?gatePlan(rect):undefined;
      const key=rect?[placement.type,placement.rotation,Boolean(rect.poly),placement.waterEdge,placement.waterDepth,placement.joins,placement.wet,lod,frozen,plan?.key,siteSeed(rect),isPasture(placement.type)?null:plantingSeed(rect),placement.stallCanopy,placement.stallSeed].join('/'):'';
      if(ghostKey!==key){if(ghost)discard(ghost.sprite,ghost.asset);ghostKey=key;ghost=null;
        if(rect){const asset=buildingAsset({...rect,...placement},lod,frozen,plan,true);ghost={asset,sprite:add(asset,preview)};
          preview.setChildIndex(blocked,preview.children.length-1);
          preview.setChildIndex(entranceMarker,preview.children.length-1);}}
      if(ghost){const [x,y]=project(...buildingOrigin(rect)),{left,top}=ghost.asset.surface;
        ghost.sprite.position.set(x+left,y+top);ghost.sprite.alpha=.66;ghost.sprite.tint=placement.reason?0xff9e92:0xb3f0b3;}
      textures.trim();
      const color=placement?.reason?0xff7669:0xace182;
      drawFootprint(outline,rect,color,.32,2/camera.zoom);drawPreviewGrid(placement?.grid,camera.zoom);
      drawEntrance(placement,camera.zoom);return lod;
    },
    animate(now){if(!animated.size)return false;const seconds=now/1000;let updated=0;
      for(const effect of animated){
        if(seconds-effect.active.last<1/30)continue;
        drawEffects(effect,seconds);
        if(++updated>=72)break;
      }
      return updated>0;},
    occludeMotion(context) {
      if (!entries.size) return;
      // Ambient animation uses a separate canvas above the map. Punch out the
      // same painted silhouettes as Pixi, including roofs above the footprint.
      context.save();
      context.globalCompositeOperation = "destination-out";
      for (const [site, {asset, snow, group}] of entries) {
        if (isPasture(site.type)) continue;
        const {surface} = snow?.sprite.alpha > .5 ? snow.asset : asset;
        context.drawImage(surface.canvas, group.x + surface.left, group.y + surface.top, surface.width, surface.height);
      }
      context.restore();
    },
    pick(x,y,u,v){const frontFirst=[...entries].sort(([,a],[,b])=>b.group.zIndex-a.group.zIndex||layer.getChildIndex(b.group)-layer.getChildIndex(a.group));
      for(const [site,{asset:{surface},group}] of frontFirst){const px=Math.floor((x-group.x-surface.left)*surface.canvas.width/surface.width),py=Math.floor((y-group.y-surface.top)*surface.canvas.height/surface.height);
        if(px<0||py<0||px>=surface.canvas.width||py>=surface.canvas.height)continue;
        if(surface.context.getImageData(px,py,1,1).data[3]>=175)return site;}
      const building=manager.buildingAt(u,v);return entries.has(building)?building:null;},
  };
}

