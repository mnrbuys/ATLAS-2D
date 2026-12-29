import { PLACEMENT_CELL_SIZE, TILE_WIDTH, TILE_HEIGHT } from "../world/grid.js";
import { castShadow } from "./building-shadow.js";
import { barrel, line, mix, oval, poly, up } from "./brewing-art.js";

// Dimensions in placement cells. A quay berth spans three, a jetty four.
const cell = PLACEMENT_CELL_SIZE * TILE_WIDTH / Math.SQRT2;
const squash = TILE_HEIGHT / TILE_WIDTH;
const sizes = [
  [1.7, .49, .7, 0],  // fishery tender
  [2.25, .57, .88, 0],
  [3.15, .91, 1.35, 9],
  [4.1, 1.16, 1.8, 13],
];

export function boatModel(tier, heading) {
  const [length, beam, rail, mast] = sizes[tier];
  // The course is already projected. Recover its ground bearing before
  // turning the hull, so a vertical course foreshortens planks, not masts.
  const bearing = Math.atan2(Math.sin(heading) / squash, Math.cos(heading));
  const dx = Math.cos(bearing), dy = Math.sin(bearing);
  const point = (x,y,z=0) => [dx*x-dy*y, squash*(dy*x+dx*y)-z];
  const clearance = Math.max(0, (beam-1)/2 + .1)*PLACEMENT_CELL_SIZE;
  return {tier, half:length*cell/2, beam:beam*cell/2, rail, mast, point, bearing, clearance};
}

export function heave(seconds, phase, moored) {
  const t = seconds * (moored ? 1.28 : 2.1) + phase * Math.PI * 2;
  return (moored ? .24 : .14) * (Math.sin(t) + .23*Math.sin(1.69*t));
}

// Taper to the keel and lift both stems above the gunwale.
function section({point,half,beam,rail}, t, side, height, width=1) {
  const radius = (1-t*t) * (1+.36*t*t);
  return point(t*half*(.87+.13*height), side*beam*width*radius*(.72+.28*height),
    rail*height*(1+.72*t**4));
}
function rim(model, height, width, steps) {
  const points = [];
  for (const side of [-1,1]) for (let i=0; i<steps; i++)
    points.push(section(model, side*(1-2*i/steps), side, height, width));
  return points;
}

export function paintWater(c, model, lod, moored) {
  const {point, half, beam, rail, mast, bearing} = model;
  castShadow(c, rim(model,0,1,10), rail);
  if (mast && lod < 2) {
    const tip = [mast*.58,mast*.21];
    line(c,[0,0],tip,"#122b3055",.36);
    if (!moored) poly(c,[up(tip,1.4),up(tip,-1.4),[mast*.24,mast*.21],[mast*.24,-.4]],"#20353438");
  }
  if (lod === 2) return;
  for (const side of [-1,1]) {
    for (const t of [-.68,-.22,.32,.66]) {
      const y = side*beam*(1-t*t);
      line(c,point(t*half,y),point((t+.14)*half,y),"#cededa99",.14);
    }
  }
  if (moored) return;
  c.save();
  c.scale(1,squash);
  c.rotate(bearing);
  for (const side of [-1,1]) {
    // Bow foam trails away in broken, widening bands.
    c.setLineDash([1.52,.29,.74,.42,.53,.18]);
    c.beginPath();
    c.moveTo(half*.92,0);
    c.quadraticCurveTo(half*.32,side*beam*1.54,-half*1.65,side*beam*2.34);
    c.strokeStyle="#d1ece287"; c.lineWidth=.28; c.stroke();
    if (lod === 0) {
      c.setLineDash([.59,.32,.27,.41]);
      c.beginPath();
      c.moveTo(-half*.64,side*beam*.42);
      c.quadraticCurveTo(-half,side*beam*.82,-half*1.8,side*beam*.81);
      c.strokeStyle="#aecfc877"; c.lineWidth=.55; c.stroke();
    }
  }
  c.restore();
}

// Short glints spread away from a resting hull or run aft along the wake.
export function paintRipples(c, {point,half,beam}, moored, time) {
  for (const side of [-1,1]) for (let i=0; i<5; i++) {
    const f = (time*(moored ? .34 : .86)+i*.37+(side+1)*.13)%1;
    const x = half*(moored ? (i-2)*.33 : .82-2.55*f);
    const y = side*(moored ? beam*(1-(x/half)**2)+f*1.3 : beam*(.28+2*f));
    c.globalAlpha = .62*Math.sin(Math.PI*f);
    line(c,point(x,y),point(x-.75,y+side*(moored ? .04 : .18)),"#d6eee5",.17);
  }
  c.globalAlpha=1;
}

function rig(c, {point,half,beam,mast,rail,tier,bearing}, lod, moored) {
  const top = [0,-mast], width = half*(.48+.19*Math.abs(Math.sin(bearing)));
  const dye = tier===3 ? "#9f4734" : "#426d70";
  const yard = moored ? mast*.55 : mast*.88;
  if (lod<2) for (const sign of [-1,1]) {
    line(c,top,point(sign*half*.93,0,rail*1.5),"#443327",.105);
    line(c,up(top,-.7),point(0,sign*beam,rail),"#58442e",.11);
  }
  line(c,[0,-rail],top,"#422e21",.48);
  if (lod<2) line(c,[-.1,-rail],[-.1,-mast],"#ad8655",.14);
  // A braced yard keeps a visible face of canvas even broadside on.
  const lean = .22*Math.cos(bearing);
  const sail = (s,t) => [width*(s*(1+.06*t)+.14*Math.sin(t*Math.PI)),
    -yard+lean*s*width+mast*.48*t+.44*(1-s*s)];
  line(c,sail(-1.12,0),sail(1.12,0),"#503721",.46);
  if (moored) {
    line(c,sail(-.96,0),sail(.96,0),"#cbba94",.72);
    if (lod<2) for (const s of [-.8,-.4,0,.4,.8])
      line(c,up(sail(s,0),.64),up(sail(s,0),-.28),"#66452d",.19);
    return;
  }
  const rows = [0,.26,.55,.8,1];
  const strip = (a,b) => [...rows.map(t=>sail(a,t)),...rows.map(t=>sail(b,t)).reverse()];
  poly(c,strip(-1,1),"#e4d2aa");
  for (let i=0;i<7;i++) {
    const a=i*2/7-1, b=a+2/7;
    if (i%2) poly(c,strip(a,b),dye);
    if (lod===0) {
      poly(c,strip(a,a+.06),"#fff7da42");
      poly(c,strip(b-.055,b),"#45271738");
    }
  }
  if (lod<2) {
    poly(c,[sail(-1,.79),sail(1,.79),sail(1,1),sail(-1,1)],"#482c222e");
    for (const side of [-1,1]) line(c,sail(side,1),point(-half*.58,side*beam*.65,rail),"#604b39",.12);
    poly(c,[top,up(top,-.92),[-2.7,-mast+.3]],dye);
  }
}


export function paintBoat(c, model, lod, moored) {
  const {point,half,beam,rail,mast} = model;
  const steps = lod===2 ? 6 : 14;
  const bands = lod===2 ? ["#593d2a"] : ["#392b21","#63432c","#815535","#a37849"];
  // Back the plank seams with dark timber so water cannot show through.
  poly(c,rim(model,1,1,steps),"#38271b");
  // Stack overlapping strakes from the waterline upwards.
  for (let i=0;i<bands.length;i++) {
    const a=rim(model,i/bands.length,1,steps), b=rim(model,(i+1)/bands.length,1,steps);
    poly(c,a,bands[i]);
    for (let j=0;j<a.length;j++) {
      const n=(j+1)%a.length;
      poly(c,[a[j],a[n],b[n],b[j]],bands[i]);
      if (lod===0) {
        line(c,b[j],b[n],"#341f1699",.11);
        if (i===2 && j%2===0) oval(c,mix(a[j],b[j],.5),.085,.085,"#271c14");
      }
    }
  }
  poly(c,rim(model,1,1,steps),"#c39a67");
  poly(c,rim(model,1,.84,steps),"#493221");
  if (lod<2) {
    const edge = (t,side) => section(model,t,side,1,.76);
    for (let i=-4;i<4;i++) {
      const a=i*.2,b=a+.19;
      poly(c,[edge(a,-1),edge(a,1),edge(b,1),edge(b,-1)],i%2?"#86613d":"#99744e");
      if (lod===0) line(c,mix(edge(a,-1),edge(b,-1),.3),mix(edge(a,1),edge(b,1),.34),"#53372466",.08);
    }
    for (const t of [-.61,-.26,.36,.64]) line(c,edge(t,-1),edge(t,1),"#d1ab76",.34);
    if (mast) {
      for (const x of [-.44,.46]) barrel(c,point(x*half,0,rail),1.36,.62);
      oval(c,point(-.18*half,0,rail+.3),.84,.56,"#bba37e");
    } else {
      for (const side of [-1,1]) {
        const tip=point(-half*.59,side*beam*(moored ? .56 : 1.86),moored?rail+.1:0);
        line(c,point(half*.23,side*.26,rail+.2),tip,"#e0bb83",.19);
        line(c,tip,up(tip,.24),"#a17a50",.47);
      }
    }
  }
  if (mast) rig(c,model,lod,moored);
}
