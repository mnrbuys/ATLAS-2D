import { buildingLOD } from "../systems/BuildingRenderer.js";
import { structureSurface } from "./building-art.js";
import { boatModel, heave, paintBoat, paintRipples, paintWater } from "./boat-art.js";
import { hash } from "../math.js";
import { project } from "../world/grid.js";
import { voyageProgress } from "../systems/Shipping.js";
import { VESSELS } from "../systems/harbour.js";

// Cache cumulative lengths per trip, independent of the camera and zoom.
export function track(points) {
  const distances = [0];
  for (let i = 1; i < points.length; i++) {
    const [x,y] = points[i], [a,b] = points[i-1];
    distances.push(distances[i-1] + Math.hypot(x-a,y-b));
  }
  const locate = fraction => {
    const d = distances.at(-1)*fraction;
    let lo = 0, hi = points.length-1;
    while (hi-lo > 1) {
      const mid = (lo+hi)>>1;
      if (distances[mid] < d) lo = mid;
      else hi = mid;
    }
    const [x,y] = points[lo], dx = points[hi][0]-x, dy = points[hi][1]-y;
    const t = (d-distances[lo]) / (distances[hi]-distances[lo] || 1);
    return [x+t*dx, y+t*dy, Math.atan2(dy,dx)];
  };
  locate.lengthInPixels = distances.at(-1);
  return locate;
}

// The edge number follows the building grid, which is isometric on screen.
function alongside(edge) {
  const [x,y] = edge % 2 ? project(0,1) : project(1,0);
  return Math.atan2(y,x);
}

// The wake can reach nearly two half-lengths astern. Keep the water and
// hull in separate cached textures so only the hull follows the swell.
function prepare(sprite, heading, lod, moored) {
  const model = boatModel(sprite.tier, heading);
  const extent = sprite.extent;
  const bounds = [-extent,-extent,extent,extent];
  const resolution = [4,2,1][lod];
  const water = structureSurface(bounds,c=>paintWater(c,model,lod,moored),resolution);
  const hull = structureSurface(bounds,c=>paintBoat(c,model,lod,moored),resolution);
  const {canvas} = sprite;
  canvas.width = canvas.height = water.canvas.width;
  Object.assign(sprite,{model,heading,lod,moored,water,hull,last:-Infinity});
}

function compose(sprite, seconds) {
  const {canvas,water,hull,model,moored,phase,extent} = sprite;
  const c = canvas.getContext("2d"), r = water.resolution;
  c.setTransform(r,0,0,r,extent*r,extent*r);
  c.clearRect(-extent,-extent,extent*2,extent*2);
  c.drawImage(water.canvas,-extent,-extent,water.width,water.height);
  if (sprite.lod===0) paintRipples(c,model,moored,seconds+phase*5);
  const rise = sprite.lod===0 ? heave(seconds,phase,moored) : 0;
  c.drawImage(hull.canvas,-extent,-extent+rise,hull.width,hull.height);
  sprite.last=seconds;
}

export function makeBoatLayer(map, probe) {
  const sprites = new Map();
  let lod = 2, seconds = 0;
  return (villages, camera, day, dt=0, opacity=1) => {
    lod = buildingLOD(camera.zoom,lod);
    if (!camera.reducedMotion) seconds += dt;
    for (const sprite of sprites.values()) sprite.active = false;
    const visible = opacity > .01 ? villages : [];
    for (const village of visible) for (const trip of village.voyages ?? []) {
      const {leg, duration, returning, atSea} = voyageProgress(trip, day);
      if (atSea) continue;
      let sprite = sprites.get(trip);
      if (!sprite) {
        const tier = VESSELS[trip.kind].draft;
        const {half,clearance} = boatModel(tier,0);
        const extent = Math.ceil(2*half+2);
        const phase = hash(Math.round(trip.origin[0]*16),Math.round(trip.origin[1]*16));
        sprite = {tier,extent,phase,clearance,locate:track(probe.course(trip.origin))};
        sprites.set(trip,sprite);
      }
      sprite.active = true;
      const length = sprite.locate.lengthInPixels;
      const harbour = Math.min(.25, 32 / (length || 1));
      const progress = leg < 1 ? leg*harbour : harbour + (1-harbour)*((leg-1)/(duration-1))**2;
      let [x,y,angle] = sprite.locate(progress);
      const moored = leg===0 || !length;
      const heading = moored && trip.edge!=null ? alongside(trip.edge) : angle + (returning ? Math.PI : 0);
      // Berths are sampled half a cell offshore. Allow for the wider hulls
      // and ease back onto the surveyed course within the first few pixels.
      if (trip.edge!=null && progress*length<6) {
        const [u,v] = [[0,-1],[1,0],[0,1],[-1,0]][trip.edge];
        const offset = sprite.clearance*(1-progress*length/6);
        const [a,b] = project(u,v);
        x += a*offset;
        y += b*offset;
      }
      const [sx,sy] = camera.screenAt(x,y);
      const radius = sprite.extent*camera.zoom;
      if (sx < -radius || sy < -radius || sx > camera.width+radius || sy > camera.height+radius) {
        if (sprite.canvas) sprite.canvas.style.display = "none";
        continue;
      }
      if (!sprite.canvas) {
        const canvas = sprite.canvas = document.createElement("canvas");
        canvas.className = "trading-boats";
        canvas.setAttribute("aria-hidden","true");
        map.append(canvas);
      }
      const {canvas} = sprite;
      canvas.style.display = "";
      canvas.style.opacity = opacity;
      canvas.style.width = canvas.style.height = (2*radius)+"px";
      canvas.style.transform = 'translate('+ (sx-radius) +'px,'+ (sy-radius) +'px)';
      if (sprite.heading!==heading || sprite.lod!==lod || sprite.moored!==moored)
        prepare(sprite,heading,lod,moored);
      if (sprite.last===-Infinity || (lod===0 && seconds-sprite.last>=1/30))
        compose(sprite,seconds);
    }
    for (const [trip,sprite] of sprites) if (!sprite.active) {
      sprite.canvas?.remove();
      sprites.delete(trip);
    }
  };
}
