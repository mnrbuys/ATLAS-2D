import { hash } from "../math.js";
import { structureSurface } from "./building-art.js";
import { edgeDistance, fieldCells, fieldContains, fieldPoly } from "../systems/field-shape.js";
import { feedingSpot, isShorn, livestockOf } from "../systems/Livestock.js";
import { project, unproject, PLACEMENT_CELL_SIZE as CELL } from "../world/grid.js";

// Cattle and sheep standing in a pasture. Each animal is its own small
// sprite so it depth-sorts with the hedges and buildings around it, the same
// way the hedge pieces and harvest sheaves do.
//
// Scale follows the villagers (about 4.2 world units tall): a cow stands
// about 2.7 at the withers and 4.6 long, a sheep about 1.5 and 2.6. Young
// start at under half size and grow with age. Coats are muted, weathered
// field colours with no outlines, lit from above.

// Far views draw fewer animals; the inspector still reports the full herd.
const SHOWN = [Infinity, 40, 16];
const RESOLUTION = [6, 3, 1.5];
const STAGES = [.45, .6, .72, .86, 1];
// Indices are stable across frame swaps. Only the two close tiers animate.
export const HERD_POSES = ["grazing","walk0","walk1","walk2","walk3","standing","lying"];
export function hoofStride(pose, offset, stride, lift) {
  if(!pose.startsWith("walk"))return [0,0];
  const phase=(Number(pose.slice(4))+offset)*Math.PI/2;
  return [Math.sin(phase)*stride,Math.max(0,Math.cos(phase))*lift];
}


// Growth stage 0-4 from the animal's age; 4 is fully grown.
function stage(animal, kind, tick) {
  const age = Math.max(0, tick - animal.born);
  return age >= kind.mature ? 4 : Math.min(3, Math.floor(4 * age / kind.mature));
}

// Changes when an animal is born, grows or changes its fleece, so the
// renderer can rebuild the herd only then.
export function herdKey(field, tick, lod) {
  const kind = livestockOf(field), herd = field.herd ?? [];
  if (!kind || !herd.length) return "";
  return herd.slice(0, SHOWN[lod] ?? 16).map(animal => isShorn(animal,tick) ? "s" : stage(animal, kind, tick)).join("");
}

// Stable grazing spots. Animals keep loosely together in a few groups, stay
// clear of the hedge and do not stand on top of each other. Spot i depends
// only on the animals before it, so a growing herd never reshuffles.
function spots(field, count, spacing) {
  const poly = fieldPoly(field), seed = field.id | 0;
  const cells = fieldCells(field).map(([u, v]) => [u + CELL / 2, v + CELL / 2]);
  if (!cells.length) return [];
  const margin = Math.min(.2,(field.u1-field.u0)*.24,(field.v1-field.v0)*.24);
  const inner = cells.filter(([u, v]) => edgeDistance(poly, u, v) >= margin);
  const pool = inner.length ? inner : cells;
  const groups = Math.max(1, Math.min(4, Math.ceil(count / 7)));
  const centres = Array.from({length: groups}, (_, g) => pool[Math.floor(hash(seed, g, 951) * pool.length)]);
  const placed = [];
  const fits = ([u, v], gap) => fieldContains(field, u, v) && edgeDistance(poly, u, v) >= margin * .8
    && placed.every(p => Math.hypot(p[0] - u, p[1] - v) >= gap);
  for (let i = 0; i < count; i++) {
    const centre = centres[i % groups];
    let spot = null;
    for (let attempt = 0; attempt < 14 && !spot; attempt++) {
      const angle = hash(seed, i * 16 + attempt, 952) * Math.PI * 2;
      const reach = (.06 + hash(seed, i * 16 + attempt, 953) * .5) * (1 + attempt * .12);
      const p = [centre[0] + Math.cos(angle) * reach, centre[1] + Math.sin(angle) * reach];
      if (fits(p, spacing)) spot = p;
    }
    // A crowded or narrow pasture: any free cell, then any cell at all.
    if (!spot) {
      const start = Math.floor(hash(seed, i, 954) * pool.length);
      for (let k = 0; k < Math.min(24,pool.length) && !spot; k++) {
        const p = pool[(start + k * 7) % pool.length];
        if (fits(p, spacing * .7)) spot = p;
      }
    }
    spot ??= pool[Math.floor(hash(seed, i, 955) * pool.length)];
    placed.push([...spot]);
  }
  return placed;
}

const COAT = {
  cow: [["#6e4b33", "#583b29", "#8a6646"], ["#7b5739", "#62442d", "#987252"], ["#4d3a2e", "#3a2c23", "#665041"],
    ["#3a322c", "#2b2521", "#514840"], ["#8a6a4a", "#6d5239", "#a3825e"], ["#b3a389","#8c7d68","#cfc2a8"]],
  sheep: [["#cfc5ad", "#aa9f87", "#ddd5c0"], ["#c6b99c", "#a2957a", "#d6cbb2"], ["#bdb197", "#998d74", "#cfc4ab"],
    ["#5e5248", "#4a3f37", "#74675b"]],
};

function ellipse(c, x, y, rx, ry, color, rotation = 0) {
  c.beginPath(); c.ellipse(x, y, rx, ry, rotation, 0, Math.PI * 2); c.fillStyle = color; c.fill();
}
function shape(c, points, color) {
  c.beginPath(); points.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath();
  c.fillStyle = color; c.fill();
}
function stroke(c, a, b, color, width) {
  c.beginPath(); c.moveTo(...a); c.lineTo(...b); c.strokeStyle = color; c.lineWidth = width; c.stroke();
}
// Soft ground shadow, cast down-right like the buildings'.
function shadow(c, rx, ry) {
  ellipse(c, rx * .18, ry * .35, rx, ry, "#1b231a33");
  ellipse(c, rx * .12, ry * .2, rx * .7, ry * .7, "#1b231a26");
}

// Origin is the middle of the animal's feet; +x is the way it faces.
function cowBody(c) {
  c.beginPath();
  c.moveTo(-2.2, -2.35);
  c.quadraticCurveTo(-2.15, -2.8, -1.7, -2.82);
  c.quadraticCurveTo(-.2, -2.62, 1.3, -2.86);
  c.quadraticCurveTo(1.85, -2.85, 2.0, -2.35);
  c.quadraticCurveTo(2.1, -1.6, 1.6, -1.3);
  c.quadraticCurveTo(0, -.95, -1.45, -1.25);
  c.quadraticCurveTo(-2.2, -1.45, -2.2, -2.35);
  c.closePath();
}
function paintCow(c, coat, pose, lod, seed, young) {
  const [body, dark, light] = coat;
  const patched = hash(seed, 1, 961) > .58;
  if (pose === "lying") {
    c.beginPath();
    c.moveTo(-1.9, 0); c.quadraticCurveTo(-2.15, -1.25, -.9, -1.4);
    c.quadraticCurveTo(.8, -1.55, 1.7, -1.05); c.quadraticCurveTo(2.0, -.3, 1.5, 0); c.closePath();
    c.fillStyle = body; c.fill();
    ellipse(c, -.25, -1.2, 1.3, .2, light);
    ellipse(c, 0, -.2, 1.6, .2, dark + "99");
    shape(c, [[1.25, -1.15], [1.75, -1.95], [2.35, -1.9], [2.5, -1.45], [1.95, -1.15]], dark);
    if (lod === 0) { ellipse(c, 1.8, -1.98, .2, .09, dark, -.5); ellipse(c, 2.42, -1.52, .13, .1, "#2e2620"); }
    return;
  }
  const grazing = pose === "grazing";
  if (lod === 2) {
    ellipse(c, 0, -2, 2.15, .9, body);
    ellipse(c, grazing ? 2.4 : 2.6, grazing ? -.9 : -2.3, .55, .45, dark);
    stroke(c, [-1.3, -1.4], [-1.3, 0], dark, .6); stroke(c, [1.3, -1.4], [1.3, 0], dark, .6);
    return;
  }
  // Far legs, in shade.
  for (const [x0, x1,offset] of [[-1.6,-1.5,2],[1.2,1.32,3]]) {
    const [dx,lift]=hoofStride(pose,offset,.48,.24);
    const foot=[x1+dx,-.05-lift],knee=[x0+dx*.25,-.78-lift*.2];
    stroke(c,[x0,-1.45],knee,dark,.43);stroke(c,knee,foot,dark,.29);
    ellipse(c,foot[0],foot[1],.19,.09,"#302820");
  }
  // Tail with a tuft.
  const tail=pose.startsWith("walk")?Math.sin(Number(pose.slice(4))*Math.PI/2)*.24:0;
  stroke(c,[-2.15,-2.45],[-2.32+tail,-1.0],dark,.15);
  if(lod===0)ellipse(c,-2.32+tail,-.92,.13,.22,"#2f2721");
  // Body: one soft silhouette, shaded underneath and lit along the back.
  cowBody(c); c.fillStyle = body; c.fill();
  c.save(); cowBody(c); c.clip();
  ellipse(c, 0, -1.1, 2.4, .5, dark + "cc");
  ellipse(c, -.2, -2.78, 1.9, .26, light + "cc");
  if (patched) {
    // An irregular pale marking, broken at the edges.
    const x = -.6 + hash(seed, 2, 961) * .9;
    ellipse(c, x, -1.95, .55, .38, "#cdc2a9", .25);
    ellipse(c, x + .35, -2.2, .32, .26, "#cdc2a9", -.3);
    ellipse(c, x - .3, -1.7, .25, .2, "#c6bba1");
    ellipse(c, 1.44, -2.43, .38, .34, "#c7bba3", -.28);
    if(hash(seed, 3, 961)>.45)ellipse(c,-1.6,-1.55,.38,.3,"#cec1a5",.6);
    if (lod === 0) for (let i = 0; i < 6; i++)
      ellipse(c, x + (hash(seed, i, 965) - .5) * 1.1, -1.95 + (hash(seed, i, 966) - .5) * .7, .09, .07, body);
  }
  if (lod === 0) {
    // Hip bone and a few rough coat strokes.
    ellipse(c, -1.6, -2.66, .22, .1, light);
    for (let i = 0; i < 9; i++) {
      const x = -1.9 + hash(seed, i, 962) * 3.6, y = -2.6 + hash(seed, i, 963) * 1.2;
      stroke(c, [x, y], [x + .2, y + .12], hash(seed, i, 964) > .5 ? light + "66" : dark + "55", .07);
    }
  }
  c.restore();
  // Near legs: thicker above the hock, dark hooves.
  for (const [x0, foot,offset] of [[-1.2,-1.08,0],[1.5,1.62,1]]) {
    const [dx,lift]=hoofStride(pose,offset,.48,.24),x1=foot+dx,knee=x0+dx*.4;
    shape(c,[[x0-.3,-1.5],[x0+.28,-1.5],[knee+.17,-.78],[x1+.16,-.08-lift],[x1-.14,-.08-lift],[knee-.16,-.78]],body);
    if(lod===0)stroke(c,[x0+.14,-1.35],[knee+.1,-.78],dark+"77",.12);
    ellipse(c,x1+.02,-.05-lift,.22,.09,"#2a221c");
  }
  // Neck and head: down in the grass, or up and looking about.
  if (grazing) {
    shape(c, [[1.45, -2.75], [2.05, -2.5], [2.75, -1.0], [2.35, -.85], [1.6, -1.75]], body);
    shape(c, [[2.3, -1.35], [2.78, -1.45], [3.1, -.4], [2.95, -.12], [2.6, -.15], [2.35, -.7]], dark);
    if (lod === 0) {
      ellipse(c, 2.95, -.22, .23, .15, "#50423b");
      ellipse(c, 3.03, -.22, .065, .048, "#231c18");
      ellipse(c, 2.25, -1.35, .24, .1, dark, -.9);
    }
  } else {
    shape(c, [[1.5, -2.8], [2.35, -2.9], [2.7, -2.3], [2.25, -1.6], [1.65, -1.8]], body);
    shape(c, [[2.3, -2.98], [3.1, -2.8], [3.42, -2.2], [3.22, -1.9], [2.65, -1.98], [2.35, -2.4]], dark);
    if (lod === 0) {
      ellipse(c,3.18,-2.12,.26,.18,"#796659");
      ellipse(c,3.32,-2.10,.07,.055,"#251d19");
      ellipse(c, 2.88, -2.58, .07, .06, "#1d1915");
      ellipse(c,2.23,-2.85,.34,.13,dark,.4);
      ellipse(c,2.22,-2.84,.16,.055,light,.4);
      // Short, worn horns.
      if(!young){
        stroke(c,[2.6,-2.95],[2.51,-3.17],"#b2a383",.15);stroke(c,[2.51,-3.17],[2.42,-3.26],"#d0c2a0",.09);
        stroke(c,[2.83,-2.95],[2.9,-3.24],"#a39476",.12);
      }
    }
  }
}

function paintSheep(c, coat, pose, lod, seed, young, shorn) {
  const [wool, shade, light] = young ? ["#ddd5c2", "#b8ad97", "#e8e1d0"] : coat;
  const face = hash(seed, 2, 971) > .55 ? "#3f362f" : "#9c8e78";
  if (pose === "lying") {
    ellipse(c, 0, -.55, 1.25, .55, wool);
    ellipse(c, -.1, -.8, .95, .25, light);
    ellipse(c, .1, -.25, 1.05, .2, shade);
    ellipse(c, 1.25, -.9, .3, .22, face);
    return;
  }
  const grazing = pose === "grazing";
  if (lod === 2) {
    ellipse(c, 0, -1.1, 1.3, .6, wool);
    ellipse(c, grazing ? 1.35 : 1.45, grazing ? -.45 : -1.25, .3, .25, face);
    return;
  }
  // Thin dark legs; the far pair in shade.
  for(const [x,offset,colour,width] of [[-.8,2,"#3a322b",.15],[.6,3,"#3a322b",.15],[-.55,0,"#4a4037",.2],[.85,1,"#4a4037",.2]]){
    const [dx,lift]=hoofStride(pose,offset,.25,.16);
    stroke(c,[x,-.55],[x+dx*.35,-.27],colour,width);
    stroke(c,[x+dx*.35,-.27],[x+dx,-.03-lift],colour,width*.76);
    ellipse(c,x+dx,-.03-lift,.10,.045,"#302722");
  }
  // Fleece: a body of overlapping tufts, shaded underneath and lit on top.
  ellipse(c, 0, -.98, 1.22, shorn?.44:.58, wool);
  if(shorn)ellipse(c,-.08,-1.16,.91,.16,light);
  else if (lod === 0) {
    for (let i = 0; i < 7; i++) ellipse(c, -1 + i * .33, -1.33 - (i % 2) * .06, .3, .24, i % 2 ? wool : light);
    ellipse(c,-1.1,-.95,.32,.38,wool);
    // Irregular overlapping fleece curls and a short woolly tail.
    ellipse(c,-1.28,-1.05,.18,.21,shade,.3);ellipse(c,-1.24,-1.19,.14,.15,light,.3);
    for (let i = 0; i < 12; i++) {
      const x = -1.05 + hash(seed, i, 972) * 2.1, y = -1.45 + hash(seed, i, 973) * .75;
      ellipse(c, x, y, .1, .08, hash(seed, i, 974) > .5 ? light : shade);
    }
  } else ellipse(c, -.05, -1.3, 1, .22, light);
  ellipse(c, .05, -.58, 1.05, .2, shade);
  // Head: down at the grass or raised.
  if (grazing) {
    ellipse(c, 1.05, -1.0, .3, .32, wool);
    shape(c, [[1.1, -1.05], [1.45, -1.0], [1.6, -.3], [1.4, -.18], [1.2, -.45]], face);
    if(lod===0){ellipse(c,1.1,-.95,.18,.08,face,-.8);ellipse(c,1.48,-.35,.057,.046,"#302620");}
  } else {
    ellipse(c, 1.1, -1.25, .32, .34, wool);
    shape(c, [[1.2, -1.75], [1.6, -1.6], [1.8, -1.2], [1.6, -1.05], [1.3, -1.2]], face);
    if(lod===0){ellipse(c,1.15,-1.68,.24,.08,face,.5);ellipse(c,1.52,-1.45,.055,.055,"#191512");ellipse(c,1.73,-1.19,.08,.06,"#332820");}
  }
}

// Shared finite art variants: species, age, coat, markings, pose, LOD and
// weather. Animals keep separate positions and deterministic movement.
export function livestockSurface(cow, age, coatIndex, variant, pose, lod, frozen, shorn=false) {
  const s=STAGES[age], young=age<4, coat=COAT[cow?"cow":"sheep"][coatIndex];
  const reach=(cow?4:2.4)*s,seed=coatIndex*4+variant;
  return structureSurface([-reach-.8,-reach-.4,reach+.8,.9],c=>{
    c.lineCap=c.lineJoin="round";
    shadow(c,(cow?2.4:1.4)*s,(cow?.6:.38)*s);
    c.scale(s,s);
    (cow?paintCow:paintSheep)(c,coat,pose,lod,seed,young,shorn);
    if(frozen&&lod===0&&pose!=="lying")ellipse(c,cow?-.2:0,cow?-2.7:-1.5,cow?1.4:.8,cow?.14:.1,"#e9eef0aa");
  },RESOLUTION[lod]??1.5);
}
export function herdSprites(field,tick,lod,frozen,acquire=(key,paint)=>({key,surface:paint()})) {
  const kind=livestockOf(field),herd=field.herd??[];
  if(!kind||!herd.length)return [];
  const cow=field.pastureType==="cow-pasture",shown=herd.slice(0,SHOWN[lod]??16);
  const places=spots(field,shown.length,cow?.17:.1),seed=field.id|0;
  return shown.map((animal,i)=>{
    const age=stage(animal,kind,tick),s=STAGES[age],coats=COAT[cow?"cow":"sheep"];
    const coatIndex=cow?Math.floor(hash(seed,i,983)*coats.length)
      :hash(seed,i,985)>.9?3:Math.floor(hash(seed,i,986)*3);
    const variant=Math.floor(hash(seed,i,987)*4),at=places[i],shorn=isShorn(animal,tick);
    const assets=(lod<2?HERD_POSES:HERD_POSES.slice(0,1)).map(pose=>{
      const key=[cow?"cow":"sheep",age,coatIndex,variant,pose,lod,frozen,shorn].join("/");
      return acquire(key,()=>livestockSurface(cow,age,coatIndex,variant,pose,lod,frozen,shorn));
    });
    return {at,assets,move:grazingWalk(field,at,i,tick,(cow?3:1.5)*s)};
  });
}

export function haySurface(field, frozen, lod) {
  return structureSurface([-5,-8,5,2], c => {
    const seed=field.id;
    ellipse(c,.55,.2,4,1.4,"#231e1559");
    ellipse(c,0,0,3.5,1.2,"#917039");
    // Loose straw at the foot, then overlapping skirts around a central pole.
    if (lod===0) for (let i=0;i<58;i++) {
      const t=hash(seed,i,810)*Math.PI*2, r=2+hash(seed,i,811)*2;
      const x=Math.cos(t)*r, y=Math.sin(t)*r*.39;
      stroke(c,[x,y],[x+.75*Math.cos(t+.5),y+.25*Math.sin(t+.5)],i%2?"#b59650":"#d5b76e",.13);
    }
    stroke(c,[0,-4],[0,-7],"#61432b",.31);
    for (let j=0;j<3;j++) {
      const y=-j*1.45, r=3.3-j*.51;
      ellipse(c,0,y-.3,r,1.12,j===0?"#997239":"#b8934e");
      shape(c,[[-r,y-.3],[-r*.53,y-2.2],[-.2,y-3.25],[r*.59,y-2.2],[r,y-.3]],"#c6a058");
      if (lod===2) continue;
      for (let i=0;i<48;i++) {
        const u=i/24-1, x=r*u;
        const base=y+Math.sqrt(1-u*u)*.95-hash(seed,i+j*48,812)*.47;
        const top=y-2.6+Math.abs(u)*.72;
        const color=u+hash(seed,i+j*48,813)*.8;
        stroke(c,[x*.47,top],[x,base],color<.15?"#e3c477":color<.85?"#cda352":"#957039",.21);
      }
    }
    if (frozen) shape(c,[[-2,-4.5],[-.2,-6.3],[1.8,-4.6],[.5,-5],[-.3,-4.6]],"#e5e9de");
  }, RESOLUTION[lod]);
}

// Only walk a segment with clearance along its whole length. Testing just
// its ends lets animals cut through a hedge on L-shaped plots.
function safeWalk(field, poly, a, b) {
  const n = Math.ceil(Math.hypot(a[0]-b[0],a[1]-b[1]) / .04) || 1;
  for (let i=1; i<=n; i++) {
    const u = a[0]+(b[0]-a[0])*i/n, v = a[1]+(b[1]-a[1])*i/n;
    if (!fieldContains(field,u,v) || edgeDistance(poly,u,v)<.04) return false;
  }
  return true;
}

export function grazingWalk(field, at, index, tick, muzzle) {
  const poly = fieldPoly(field), seed = field.id*131+index;
  const stack = feedingSpot(field), [sx,sy] = project(...stack);
  const side = index%2 ? 1 : -1;
  // Alternate sides of the rick, leaving room for the head and shoulders.
  const offsets = [index%4 < 2 ? .65 : -1.8, 2, -2];
  const slot = offsets.flatMap(dy=>[side,-side].map(sign=>unproject(sx+sign*(muzzle+2),sy+dy)))
    .find(point=>safeWalk(field,poly,at,point));
  const feeder = !!slot;
  const groups = Math.max(1,Math.ceil(field.herd.length/4));
  const towardHay = feeder && project(...slot)[0]<sx ? 1 : -1;
  let target, last=tick, pause=hash(seed,1,982)*2, steps=0, trip=0;
  let facing=side, hay=false;
  return (now, still=false) => {
    const elapsed = Math.max(0,Math.min(.5,now-last));
    last = now;
    // Leave the stack for short grazing bouts while grass is available.
    const turn = Math.floor((still ? 0 : now)/14)%groups===Math.floor(index/4);
    const feeding = feeder && field.hay>0 && turn && (still || !field.grass || (now+index*6)%14<10);
    if (feeding !== hay) {
      hay = feeding;
      target = feeding ? slot : null;
      pause = 0;
    }
    if (still) {
      if (feeding) { at[0]=slot[0]; at[1]=slot[1]; facing=towardHay; }
      return {facing,frame:0};
    }
    if (!target && !feeding && (pause-=elapsed)<=0) {
      const [x,y] = project(...at);
      for (let attempt=0; attempt<16; attempt++) {
        const angle = hash(seed,++trip,990)*2*Math.PI;
        const distance = 3+hash(seed,trip,991)*7;
        const next = unproject(x+Math.cos(angle)*distance,y+Math.sin(angle)*distance*.6);
        if (safeWalk(field,poly,at,next) && (!feeder || safeWalk(field,poly,next,slot))) {
          target=next;
          break;
        }
      }
      pause = 1+hash(seed,trip,992)*2;
    }
    if(!target){
      // Rest and look up between grazing bouts. Feeding and low-motion
      // views always keep the original head-down frame.
      const rest=(Math.floor(now/3)+index*3)%13;
      return {facing,frame:feeding?0:rest===2?6:rest===4||rest===5?5:0};
    }
    const du=target[0]-at[0], dv=target[1]-at[1];
    const [dx,dy]=project(du,dv), distance=Math.hypot(dx,dy);
    const move=Math.min(distance,elapsed*3.2);
    if (distance>0) {
      at[0]+=du*move/distance;
      at[1]+=dv*move/distance;
      facing = dx<0 ? -1 : 1;
      steps+=move;
    }
    if (move>=distance) {
      target=null;
      if (feeding) facing=towardHay;
    }
    return {facing,frame:target ? 1+Math.floor(steps*3.2)%4 : 0};
  };
}

