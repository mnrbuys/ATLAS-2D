import { clamp, hash } from "../math.js";
import { tileToGeo } from "../world/britain.js";
import { Biome } from "../config.js";

// Art-direction palettes, not a geological or historical survey. The same
// structural material/type remains selected by the existing building painter.
const REGIONS = Object.freeze({
  lowland: {stone:[14,12,7], plaster:"#ddd1ad", timber:"#674b35", roof:[12,9,0], brace:"diagonal"},
  east: {stone:[5,3,-6], plaster:"#d8c5a2", timber:"#735238", roof:[15,10,2], brace:"paired"},
  west: {stone:[2,-4,-9], plaster:"#bda68d", timber:"#5e4637", roof:[-7,-4,-5], brace:"diagonal"},
  upland: {stone:[-15,-9,-3], plaster:"#b9b7a2", timber:"#5d5347", roof:[-13,-9,-2], brace:"sparse"},
});
const DEFAULT = Object.freeze({key:"default", region:"default", stone:[0,0,0],
  plaster:"#cbb995", timber:"#5a4230", roof:[0,0,0], brace:"diagonal", condition:1, damp:.5});
let current = DEFAULT;

const FLAT=new Set(["timber-quay","wooden-jetty","fish-pond","saltern","cow-pasture","sheep-pasture","horse-pasture","surface-mine","quarry","clay-pit","market-stall"]);
export const architectureStyle = () => current;
export function withArchitecture(style, paint) {
  const previous=current;
  current=style??DEFAULT;
  try {return paint();} finally {current=previous;}
}

// The game uses a 360-day year. Three appearance grades avoid monthly
// texture churn. Legacy/NPC buildings have stable, already-lived-in art.
export function buildingCondition(site, tick=0, preview=false) {
  if(preview || site.construction) return 0;
  if(!Number.isFinite(site.builtAt)) return 1;
  const age=Math.max(0,tick-site.builtAt);
  return age<360?0:age<1800?1:2;
}
export function nextConditionTick(site, tick) {
  if(FLAT.has(site.type)||site.construction||!Number.isFinite(site.builtAt))return Infinity;
  const age=tick-site.builtAt;
  return age<360?site.builtAt+360:age<1800?site.builtAt+1800:Infinity;
}

// Six paint milestones within the original three gameplay phases.
export function constructionVisualStage(site) {
  if(!site.construction && !site.upgrade)return 0;
  return clamp(1+Math.floor((site.completion??0)*6/100),1,6);
}
export function architectureFor(site, terrain, tick=0, preview=false) {
  if(FLAT.has(site.type))return DEFAULT;
  const u=(site.u0+site.u1)/2,v=(site.v0+site.v1)/2;
  const [lon,lat]=tileToGeo(u,v);
  const i=terrain?.index(Math.floor(u),Math.floor(v));
  const elevation=terrain?.elevation?.[i]??0;
  const biome=terrain?.biome?.[i];
  const moisture=terrain?.moisture?.[i]??.5;
  const coast=(terrain?.coast?.[i]??100)<30;
  const variation=(hash(Math.floor(u/48),Math.floor(v/48),1001)-.5)*.42;
  const region=lat+variation>55.1 || elevation>255 || biome===Biome.PINEWOOD || biome===Biome.MONTANE_GRASS
    ? "upland" : lon+variation<-3.05 ? "west" : lon+variation>-.6 ? "east" : "lowland";
  const damp=moisture>.69||coast||region==="west"? .83 : moisture<.38?.28:.51;
  const condition=buildingCondition(site,tick,preview);
  return {...REGIONS[region],region,damp,condition,key:[region,damp,condition].join("/")};
}

export function tintRGB(rgb, offsets, light=1) {
  return rgb.map((v,i)=>Math.round(clamp((v+offsets[i])*light,0,255)));
}
export function materialHex(hex, offsets) {
  return "#"+tintRGB([1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)),offsets)
    .map(v=>v.toString(16).padStart(2,"0")).join("");
}
export function rgbText(rgb) {return "rgb("+rgb.join(",")+")";}
