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

function paint(ctx, tier, heading, scale, moored) {
  const beam = [0,1.6,2.5,3.2][tier];
  ctx.save();
  ctx.scale(scale, scale);
  ctx.save();
  ctx.rotate(heading);
  ctx.lineWidth = .45;
  ctx.strokeStyle = "#e9f7ebaa";
  if (!moored) for (const side of [-1,1]) {
    ctx.beginPath();
    ctx.moveTo(5,0);
    ctx.quadraticCurveTo(0,side*(beam+1),-11,side*(beam+2));
    ctx.stroke();
  }
  ctx.fillStyle = "#a96b37";
  ctx.strokeStyle = "#412918";
  ctx.beginPath();
  ctx.moveTo(-7,0);
  ctx.bezierCurveTo(-3,-beam*1.35,3,-beam*1.35,7,0);
  ctx.bezierCurveTo(3,beam*1.35,-3,beam*1.35,-7,0);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#603c25";
  ctx.beginPath(); ctx.ellipse(0,0,5,beam*.67,0,0,Math.PI*2); ctx.fill();
  ctx.fillStyle = "#deb777";
  for (const x of [-3.5,-1,1.5]) ctx.fillRect(x,-beam*.6,1.7,beam*1.2);
  if (tier === 1 && !moored) {
    ctx.strokeStyle = "#e3bd86";
    ctx.beginPath(); ctx.moveTo(-4,-4); ctx.lineTo(-2,3); ctx.stroke();
  }
  ctx.restore();
  if (tier > 1 && !moored) {
    ctx.lineWidth = .45;
    ctx.strokeStyle = "#422c1c";
    ctx.beginPath(); ctx.moveTo(0,0); ctx.lineTo(0,-11); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-5,-10); ctx.lineTo(4,-9);
    ctx.quadraticCurveTo(6,-6,5,-3); ctx.lineTo(-4,-4);
    ctx.quadraticCurveTo(-3,-7,-5,-10);
    ctx.fillStyle = "#fff0c4";
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = tier === 3 ? "#a5412a" : "#567575";
    for (const x of [-3,0,3]) {
      ctx.beginPath(); ctx.moveTo(x,-9.7+x*.1); ctx.lineTo(x+1,-9.6+x*.1);
      ctx.quadraticCurveTo(x+2.5,-6,x+2,-3.5+x*.1);
      ctx.lineTo(x+1,-3.6+x*.1); ctx.quadraticCurveTo(x+1.5,-6,x,-9.7+x*.1); ctx.fill();
    }
  }
  ctx.restore();
}

// Only active charters have sprites. Move a small canvas with the boat so
// sailing never invalidates the terrain or a screen-sized overlay.
export function makeBoatLayer(map, probe) {
  const sprites = new Map();
  return (villages, camera, day) => {
    for (const sprite of sprites.values()) sprite.active = false;
    for (const village of villages) for (const trip of village.voyages ?? []) {
      const {leg, duration, returning, atSea} = voyageProgress(trip, day);
      if (atSea || camera.zoom < .25) continue;
      let sprite = sprites.get(trip);
      if (!sprite) {
        const canvas = document.createElement("canvas");
        canvas.className = "trading-boats";
        canvas.setAttribute("aria-hidden","true");
        canvas.width = canvas.height = 192;
        canvas.style.width = canvas.style.height = "96px";
        map.append(canvas);
        sprite = {canvas, locate:track(probe.course(trip.origin))};
        sprites.set(trip,sprite);
      }
      sprite.active = true;
      // Give the player a day to see the boat cast off even when the
      // estuary is thousands of screen widths away.
      const harbour = Math.min(.25, 32 / (sprite.locate.lengthInPixels || 1));
      const progress = leg < 1 ? leg*harbour : harbour + (1-harbour)*((leg-1)/(duration-1))**2;
      const [x,y,angle] = sprite.locate(progress);
      const [sx,sy] = camera.screenAt(x,y);
      const {canvas} = sprite;
      canvas.hidden = sx < -48 || sy < -48 || sx > camera.width+48 || sy > camera.height+48;
      if (canvas.hidden) continue;
      canvas.style.transform = 'translate('+ (sx-48) +'px,'+ (sy-48) +'px)';
      const moored = leg === 0;
      const heading = moored && trip.edge != null ? alongside(trip.edge) : angle + (returning ? Math.PI : 0);
      if (sprite.heading === heading && sprite.zoom === camera.zoom && sprite.moored === moored) continue;
      sprite.moored = moored;
      sprite.heading = heading;
      sprite.zoom = camera.zoom;
      const ctx = canvas.getContext("2d"), tier = VESSELS[trip.kind].draft;
      ctx.setTransform(2,0,0,2,96,96);
      ctx.clearRect(-48,-48,96,96);
      paint(ctx,tier,heading,Math.max(.6,camera.zoom*(.25+tier*.14)),moored);
    }
    for (const [trip,sprite] of sprites) if (!sprite.active) {
      sprite.canvas.remove();
      sprites.delete(trip);
    }
  };
}
