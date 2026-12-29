import {clamp, fade, hash, mix} from "../math.js";
import {unproject} from "../world/grid.js";

// Month-centre values. Blend through December/January without sampling the
// fraction of a day. All illumination stays in the same daylight direction.
const MIST = [.69,.57,.45,.32,.20,.11,.08,.16,.42,.71,.86,.76];
const WIND = [.78,.74,.64,.48,.39,.32,.28,.36,.46,.66,.76,.82];
function seasonal(curve, month, progress) {
  const m = month - 1 + progress - .5;
  const i = Math.floor(m);
  return mix(curve[(i+12)%12], curve[(i+13)%12], fade(m-i));
}

export function atmosphere(month, progress, local) {
  const wet = local.strength;
  const storm = local.type === "storm" ? wet : 0;
  const snow = local.type === "snow" ? wet : 0;
  return {
    mist: clamp(seasonal(MIST,month,progress) + wet*.31 + snow*.12 - storm*.44, 0, 1),
    wind: seasonal(WIND,month,progress) + wet*.25 + storm*.82,
    cloud: 1 + wet*.32,
  };
}

// Raster distances are tenths of a terrain cell. Ground fog settles in damp
// hollows and beside channels. Avoid putting a white blanket over open sea.
export function mistWeight(terrain, x, y) {
  const [u,v] = unproject(x,y);
  const i = terrain.index(Math.floor(u), Math.floor(v));
  if (i < 0 || !terrain.land[i]) return 0;
  const low = 1 - fade(clamp(terrain.elevation[i] / 290, 0, 1));
  const bank = 1 - clamp(Math.min(terrain.coast[i],terrain.streamDistance[i],
    Math.abs(terrain.lakeDistance[i])) / 65, 0, 1);
  return clamp(low*(.12 + terrain.moisture[i]*.54 + bank*.62),0,1);
}

function mistStamp(seed) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const c = canvas.getContext("2d");
  // Overlapping wisps with a cool underside. Never allocate gradients per frame.
  for (let i=0;i<44;i++) {
    const x = 38 + 180*hash(i,seed,507);
    const y = 32 + Math.sin(x*.046+seed)*6 + (hash(i,seed,508)-.5)*14;
    const r = 13 + hash(i,seed,509)*24;
    c.setTransform(1,0,0,.48,x,y);
    const g = c.createRadialGradient(0,0,0,0,0,r);
    g.addColorStop(0,y>32?"rgba(180,200,200,.20)":"rgba(245,243,222,.24)");
    g.addColorStop(1,"rgba(213,225,220,0)");
    c.fillStyle = g;
    c.fillRect(-r,-r,2*r,2*r);
  }
  return canvas;
}

// A quarter-resolution bank extends beyond the camera so small pans and wind
// only move the cached image. Terrain is immutable for the lifetime of a map.
export function makeMist(terrain) {
  const stamps = [];
  const pad = 128;
  let bank, originX, originY, zoom, width, height;
  function rebuild(camera) {
    if (!bank) {
      bank = document.createElement("canvas");
      stamps.push(mistStamp(0), mistStamp(1), mistStamp(2));
    }
    zoom = camera.zoom;
    width = camera.width + 2*pad;
    height = camera.height + 2*pad;
    const [left,top] = camera.bounds();
    originX = left-pad/zoom;
    originY = top-pad/zoom;
    const right = originX+width/zoom, bottom = originY+height/zoom;
    if (bank.width !== Math.ceil(width/4)) bank.width = Math.ceil(width/4);
    if (bank.height !== Math.ceil(height/4)) bank.height = Math.ceil(height/4);
    const ctx = bank.getContext("2d");
    ctx.setTransform(bank.width/width,0,0,bank.height/height,0,0);
    ctx.clearRect(0,0,width,height);
    for (let row=Math.floor((originY-72)/106);row<=Math.ceil((bottom+72)/106);row++) {
      for (let col=Math.floor((originX-250)/226);col<=Math.ceil((right+250)/226);col++) {
        const seed = hash(col,row,723);
        const x = (col + hash(col,row,721))*226;
        const y = (row + hash(col,row,722))*106;
        const alpha = mistWeight(terrain,x,y)*(.22+seed*.23);
        if (alpha < .045) continue;
        const sx = (x-originX)*zoom, sy = (y-originY)*zoom;
        const w = (305+seed*190)*zoom, h = w*(.18+hash(col,row,724)*.09);
        if (sx+w/2<0 || sy+h/2<0 || sx-w/2>width || sy-h/2>height) continue;
        ctx.globalAlpha = alpha;
        ctx.drawImage(stamps[Math.floor(seed*3)],sx-w/2,sy-h/2,w,h);
      }
    }
  }
  return (ink,camera,travel,strength) => {
    // Close map projection is axis aligned above the atlas transition.
    const opacity = strength * fade(clamp((camera.zoom-.25)/.45,0,1))
      * fade(clamp((strength-.08)/.2,0,1));
    if (opacity < .015) return;
    if (zoom !== camera.zoom || width !== camera.width+2*pad || height !== camera.height+2*pad)
      rebuild(camera);
    let [x,y] = camera.screenAt(originX,originY);
    if (Math.abs(x+pad)>pad/2 || Math.abs(y+pad)>pad/2) {
      rebuild(camera);
      [x,y] = camera.screenAt(originX,originY);
    }
    const offset = Math.sin(travel*.019)*Math.min(60,18*zoom);
    ink.save();
    ink.globalAlpha = opacity;
    ink.drawImage(bank,x+offset,y-offset*.15,width,height);
    ink.restore();
  };
}
